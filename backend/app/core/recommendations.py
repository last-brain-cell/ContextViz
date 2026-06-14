"""Actionable recommendations.

Composes the X-ray at the session's peak-context turn with the economics summary
and emits ranked, concrete cards. Each rule reports the token impact it found, so
the panel can rank by what actually matters and cap the noise.
"""

from __future__ import annotations

from typing import Any

from . import paths
from .economics import compute_economics
from .parser import ParsedSession
from .reconstruction import reconstruct
from .redundancy import analyze as analyze_redundancy
from .subagents import report_for_subdir
from .timeline import build_timeline


def _mcp_servers_used(session: ParsedSession) -> bool:
    """Did any tool call actually hit an MCP server (tool name like mcp__server__x)?"""
    for r in session.records:
        if r.get("type") != "assistant":
            continue
        for b in r.get("message", {}).get("content", []) or []:
            if isinstance(b, dict) and b.get("type") == "tool_use":
                if str(b.get("name", "")).startswith("mcp__"):
                    return True
    return False

# severity -> sort weight
_SEV_WEIGHT = {"danger": 3, "warn": 2, "good": 1, "info": 0}

# Thresholds
TOOL_BLOAT_WARN = 0.25
TOOL_BLOAT_DANGER = 0.40
SINGLE_ITEM_TOKENS = 15_000
LIMIT_WARN = 0.70
LIMIT_DANGER = 0.85


def _money(x: float) -> str:
    return f"${x:,.2f}" if x >= 0.01 else f"${x * 100:.2f}¢"


def _peak_turn(session: ParsedSession):
    return max(session.turns, key=lambda t: t.prompt_tokens, default=None)


def generate(session: ParsedSession) -> dict[str, Any]:
    recs: list[dict[str, Any]] = []
    peak = _peak_turn(session)
    if peak is None:
        return {"sessionId": session.session_id, "recommendations": []}

    breakdown = reconstruct(session, peak.anchor_uuid) or {}
    econ = compute_economics(session)
    total = breakdown.get("total", 0)
    window = breakdown.get("contextWindow", 200_000)
    cats = {c["key"]: c for c in breakdown.get("categories", [])}

    # 1. Context approaching the window limit.
    fill = total / window if window else 0
    if fill >= LIMIT_WARN:
        sev = "danger" if fill >= LIMIT_DANGER else "warn"
        recs.append({
            "id": "context-limit",
            "severity": sev,
            "title": f"Peak context hit {fill * 100:.0f}% of the window",
            "detail": f"This session peaked at {total:,} of {window:,} tokens. "
                      "Past ~85% the model starts losing the earliest context.",
            "evidence": f"{total:,} / {window:,} tokens",
            "suggestedAction": "Run /compact, or split the work into a fresh session.",
            "impactTokens": total,
        })

    # 2. Tool-result bloat.
    tools = cats.get("tools")
    if tools and total:
        frac = tools["tokens"] / total
        if frac >= TOOL_BLOAT_WARN:
            sev = "danger" if frac >= TOOL_BLOAT_DANGER else "warn"
            recs.append({
                "id": "tool-bloat",
                "severity": sev,
                "title": f"Tool results are {frac * 100:.0f}% of context",
                "detail": f"{tools['tokens']:,} tokens of tool output are pinned in the "
                          "window. Old results rarely need to stay resident.",
                "evidence": f"{tools['tokens']:,} tokens across {len(tools['items'])} results",
                "suggestedAction": "Run /compact to summarize, or avoid re-reading large files.",
                "impactTokens": tools["tokens"],
            })

    # 3. A single oversized item (tool result or file-bearing tool call).
    biggest = None
    for key in ("tools", "history"):
        for it in cats.get(key, {}).get("items", []):
            if it["id"] == "rollup":
                continue
            if biggest is None or it["tokens"] > biggest["tokens"]:
                biggest = it
    if biggest and biggest["tokens"] >= SINGLE_ITEM_TOKENS:
        recs.append({
            "id": "single-item",
            "severity": "warn",
            "title": f"One item is {biggest['tokens']:,} tokens",
            "detail": f"“{biggest['label']}” alone occupies "
                      f"{biggest['tokens'] / total * 100:.0f}% of the window.",
            "evidence": biggest.get("detail") or biggest["label"],
            "suggestedAction": "Read a slice (offset/limit) or grep instead of the whole file.",
            "impactTokens": biggest["tokens"],
        })

    # 4. Cache thrash — paying to write the cache but rarely reading it.
    if len(session.turns) >= 5 and econ["cacheHitRate"] < 20 and econ["tokens"]["cacheCreation"] > 0:
        recs.append({
            "id": "cache-thrash",
            "severity": "warn",
            "title": f"Low cache hit rate ({econ['cacheHitRate']:.0f}%)",
            "detail": "The prompt prefix keeps changing, so the cache is rewritten "
                      "instead of reused — you pay the write premium without the reads.",
            "evidence": f"{econ['tokens']['cacheCreation']:,} written vs "
                        f"{econ['tokens']['cacheRead']:,} read",
            "suggestedAction": "Avoid edits that invalidate early context mid-session.",
            "impactTokens": econ["tokens"]["cacheCreation"],
        })

    # 4b. Rabbit hole — a long run of the same tool with no user turn between.
    tl = build_timeline(session)
    worst_hole = max(tl["rabbitHoles"], key=lambda h: h["count"], default=None)
    if worst_hole and worst_hole["count"] >= 6:
        mins = worst_hole["totalMs"] / 60000
        span = f"{mins:.0f} min" if mins >= 1 else f"{worst_hole['totalMs'] / 1000:.0f}s"
        recs.append({
            "id": "rabbit-hole",
            "severity": "warn",
            "title": f"{worst_hole['count']} consecutive {worst_hole['tool']} calls",
            "detail": f"A run of {worst_hole['count']} back-to-back {worst_hole['tool']} "
                      f"calls over {span} — a possible exploration loop.",
            "evidence": f"{worst_hole['count']}× {worst_hole['tool']} · {span}",
            "suggestedAction": "Delegate broad searches to a subagent, or narrow the query.",
            "impactTokens": 0,
        })

    # 6. MCP instructions injected but never used.
    mcp = cats.get("mcp")
    if mcp and mcp["tokens"] > 600 and not _mcp_servers_used(session):
        names = ", ".join(i["label"] for i in mcp["items"][:3])
        recs.append({
            "id": "unused-mcp",
            "severity": "warn",
            "title": f"MCP instructions ({mcp['tokens']:,} tokens) went unused",
            "detail": f"Instruction blocks from {names or 'MCP servers'} sit in every "
                      "prompt, but no MCP tool was called this session.",
            "evidence": f"{mcp['tokens']:,} tokens · {len(mcp['items'])} server(s)",
            "suggestedAction": "Disable unused MCP servers for this project to reclaim the tokens.",
            "impactTokens": mcp["tokens"],
        })

    # 7. Bulky CLAUDE.md / memory.
    memory = cats.get("memory")
    if memory and memory["tokens"] >= 4_000:
        recs.append({
            "id": "bulky-memory",
            "severity": "info",
            "title": f"CLAUDE.md memory is {memory['tokens']:,} tokens",
            "detail": f"{len(memory['items'])} memory file(s) load into every prompt. "
                      "Trimming them frees context on every single turn.",
            "evidence": f"{memory['tokens']:,} tokens across {len(memory['items'])} files",
            "suggestedAction": "Tighten CLAUDE.md — keep only durable, high-signal guidance.",
            "impactTokens": memory["tokens"],
        })

    # 8. Image cost.
    images = cats.get("images")
    if images and images["tokens"] >= 3_000:
        recs.append({
            "id": "image-cost",
            "severity": "info",
            "title": f"Images occupy ~{images['tokens']:,} tokens",
            "detail": f"{len(images['items'])} inline image(s) stay pinned in context and "
                      "can't be cached as cheaply as text.",
            "evidence": f"{images['tokens']:,} tokens · {len(images['items'])} images",
            "suggestedAction": "Drop images once you've extracted what you need from them.",
            "impactTokens": images["tokens"],
        })

    # 9. Heavy subagent spend (hidden from the main transcript).
    sub_dir = paths.subagents_dir(session.path.parent, session.session_id)
    sub = report_for_subdir(sub_dir, session.session_id)
    if sub["totals"]["count"] > 0 and sub["totals"]["costUsd"] >= 0.5:
        st = sub["totals"]
        recs.append({
            "id": "subagent-cost",
            "severity": "info",
            "title": f"Subagents spent {_money(st['costUsd'])} off-transcript",
            "detail": f"{st['count']} spawned agent(s) ran {st['toolCalls']} tool calls and "
                      f"{st['outputTokens']:,} output tokens the main session never displays.",
            "evidence": f"{st['count']} agents · {_money(st['costUsd'])} · {st['toolCalls']} tools",
            "suggestedAction": "",
            "impactTokens": st["outputTokens"],
        })

    # 10. Redundant context — content re-fetched and carried more than once.
    red = analyze_redundancy(session)
    rt = red["totals"]
    if rt["wastedTokens"] >= 3_000:
        top = red["groups"][0] if red["groups"] else None
        top_str = ""
        if top:
            top_str = f" Worst: {top['tool']} {top['label']} read {top['totalCount']}× unchanged."
        recs.append({
            "id": "redundant-context",
            "severity": "warn",
            "title": f"{rt['wastedTokens']:,} tokens of redundant context carried",
            "detail": f"{rt['redundantFetches']} avoidable re-fetch(es) across "
                      f"{rt['groups']} item(s) sat in the window after the content was "
                      f"already there.{top_str}",
            "evidence": f"{rt['wastedTokens']:,} wasted tokens · ~{_money(rt['wastedCostUsd'])} carry cost",
            "suggestedAction": "Don't re-read unchanged files; /compact to drop stale copies.",
            "impactTokens": rt["wastedTokens"],
        })

    # 5. Cache win (positive reinforcement).
    if econ["savedUsd"] > 0:
        recs.append({
            "id": "cache-win",
            "severity": "good",
            "title": f"Prompt caching saved {_money(econ['savedUsd'])}",
            "detail": f"{econ['tokens']['cacheRead']:,} tokens were served from cache at "
                      f"0.1× — {econ['savedPct']:.0f}% off the no-cache cost of "
                      f"{_money(econ['costWithoutCacheUsd'])}.",
            "evidence": f"actual {_money(econ['totalCostUsd'])} vs "
                        f"{_money(econ['costWithoutCacheUsd'])} uncached",
            "suggestedAction": "",
            "impactTokens": econ["tokens"]["cacheRead"],
        })

    recs.sort(key=lambda r: (_SEV_WEIGHT.get(r["severity"], 0), r["impactTokens"]), reverse=True)
    return {
        "sessionId": session.session_id,
        "peakLeaf": peak.anchor_uuid,
        "recommendations": recs[:6],
    }

"""Impact Ledger — what Claude Code cost, saved, and shipped.

A founder-grade rollup across every project and session: total AI spend, the money
prompt-caching saved, throughput (PRs shipped, via the transcript's `pr-link`
records), cost-per-PR, spend by project, and a daily spend trend. Plus a dev-grade
drilldown to the priciest sessions.

This only reads `usage` numbers, `pr-link`, timestamps and model per line — no
tokenization — so a full scan of hundreds of sessions stays fast. Cached by a
signature of every session file's mtime.
"""

from __future__ import annotations

from datetime import datetime, timezone
from functools import lru_cache
from pathlib import Path
from typing import Any

from .. import config
from . import jsonl, paths
from ..index import project_index


def _ts_ms(iso: str | None) -> float | None:
    if not iso:
        return None
    try:
        return datetime.fromisoformat(iso.replace("Z", "+00:00")).timestamp() * 1000
    except ValueError:
        return None


def _scan_session(path: Path) -> dict[str, Any] | None:
    actual = no_cache = 0.0
    output = prompt = turns = 0
    models: list[str] = []
    prs: dict[str, dict[str, Any]] = {}
    first_ms: float | None = None
    last_ms: float | None = None
    first_prompt: str | None = None

    for obj in jsonl.iter_records(path):
        t = obj.get("type")
        ts = _ts_ms(obj.get("timestamp"))
        if ts is not None:
            first_ms = ts if first_ms is None else min(first_ms, ts)
            last_ms = ts if last_ms is None else max(last_ms, ts)

        if t == "pr-link" and obj.get("prUrl"):
            prs[obj["prUrl"]] = {
                "prUrl": obj.get("prUrl"),
                "prNumber": obj.get("prNumber"),
                "repo": obj.get("prRepository"),
                "ms": _ts_ms(obj.get("timestamp")) or last_ms,
            }
        elif t == "assistant":
            msg = obj.get("message", {})
            usage = msg.get("usage")
            if not usage:
                continue
            turns += 1
            model = msg.get("model")
            if model and model not in models:
                models.append(model)
            pricing = config.pricing_for(model)
            in_per = pricing["input"] / 1_000_000
            out_per = pricing["output"] / 1_000_000
            inp = int(usage.get("input_tokens", 0) or 0)
            cr = int(usage.get("cache_read_input_tokens", 0) or 0)
            cc = int(usage.get("cache_creation_input_tokens", 0) or 0)
            out = int(usage.get("output_tokens", 0) or 0)
            actual += inp * in_per + cc * in_per * config.CACHE_WRITE_5M_MULT \
                + cr * in_per * config.CACHE_READ_MULT + out * out_per
            no_cache += (inp + cr + cc) * in_per + out * out_per
            output += out
            prompt += inp + cr + cc
        elif t == "user" and first_prompt is None:
            content = obj.get("message", {}).get("content")
            if isinstance(content, str) and content.strip():
                first_prompt = content.strip()[:120]

    if turns == 0 and not prs:
        return None
    return {
        "sessionId": path.stem,
        "models": models,
        "actual": actual,
        "saved": no_cache - actual,
        "output": output,
        "prompt": prompt,
        "turns": turns,
        "prs": list(prs.values()),
        "firstMs": round(first_ms) if first_ms else None,
        "lastMs": round(last_ms) if last_ms else None,
        "durationMs": round(last_ms - first_ms) if first_ms and last_ms else 0,
        "firstPrompt": first_prompt,
    }


def _global_signature() -> tuple:
    sig = []
    for pdir in paths.list_project_dirs():
        for f in paths.session_jsonl_files(pdir):
            sig.append((str(f), f.stat().st_mtime_ns))
    return tuple(sorted(sig))


@lru_cache(maxsize=2)
def _build(_sig: tuple) -> dict[str, Any]:
    projects = {p["dirName"]: p for p in project_index.list_projects()}
    sessions: list[dict[str, Any]] = []

    for pdir in paths.list_project_dirs():
        meta = projects.get(pdir.name)
        label = meta["label"] if meta else pdir.name
        proj_id = meta["id"] if meta else None
        proj_path = meta["path"] if meta else pdir.name
        for f in paths.session_jsonl_files(pdir):
            rec = _scan_session(f)
            if rec is None:
                continue
            rec.update({"projectLabel": label, "projectId": proj_id, "projectPath": proj_path})
            sessions.append(rec)

    spend = sum(s["actual"] for s in sessions)
    saved = sum(s["saved"] for s in sessions)
    output = sum(s["output"] for s in sessions)
    prompt = sum(s["prompt"] for s in sessions)

    # Shipped PRs (dedup by url; attribute the cost of sessions that reference each).
    pr_cost: dict[str, float] = {}
    pr_meta: dict[str, dict[str, Any]] = {}
    pr_sessions: dict[str, int] = {}
    for s in sessions:
        for pr in s["prs"]:
            url = pr["prUrl"]
            pr_cost[url] = pr_cost.get(url, 0) + s["actual"]
            pr_sessions[url] = pr_sessions.get(url, 0) + 1
            if url not in pr_meta or (pr.get("ms") or 0) > (pr_meta[url].get("ms") or 0):
                pr_meta[url] = {**pr, "projectLabel": s["projectLabel"], "projectId": s["projectId"]}
    shipped = [{
        "prUrl": url, "prNumber": pr_meta[url].get("prNumber"), "repo": pr_meta[url].get("repo"),
        "projectLabel": pr_meta[url].get("projectLabel"), "projectId": pr_meta[url].get("projectId"),
        "ms": pr_meta[url].get("ms"),
        "cost": round(pr_cost[url], 2), "sessions": pr_sessions[url],
    } for url in pr_cost]
    shipped.sort(key=lambda p: p.get("ms") or 0, reverse=True)

    # By project.
    by_project: dict[str, dict[str, Any]] = {}
    for s in sessions:
        key = s["projectLabel"]
        b = by_project.setdefault(key, {
            "label": key, "projectId": s["projectId"], "path": s["projectPath"],
            "spend": 0.0, "saved": 0.0, "sessions": 0, "prs": 0,
        })
        b["spend"] += s["actual"]
        b["saved"] += s["saved"]
        b["sessions"] += 1
        b["prs"] += len(s["prs"])
    project_rows = sorted(by_project.values(), key=lambda b: b["spend"], reverse=True)
    for b in project_rows:
        b["spend"] = round(b["spend"], 2)
        b["saved"] = round(b["saved"], 2)
        b["costPerPr"] = round(b["spend"] / b["prs"], 2) if b["prs"] else None

    # Daily trend.
    by_day: dict[str, dict[str, Any]] = {}
    for s in sessions:
        if not s["lastMs"]:
            continue
        day = datetime.fromtimestamp(s["lastMs"] / 1000, tz=timezone.utc).strftime("%Y-%m-%d")
        d = by_day.setdefault(day, {"day": day, "spend": 0.0, "sessions": 0})
        d["spend"] += s["actual"]
        d["sessions"] += 1
    days = sorted(by_day.values(), key=lambda d: d["day"])
    for d in days:
        d["spend"] = round(d["spend"], 2)

    # Priciest sessions (dev drilldown).
    top = sorted(sessions, key=lambda s: s["actual"], reverse=True)[:12]
    top_sessions = [{
        "sessionId": s["sessionId"], "projectId": s["projectId"], "projectLabel": s["projectLabel"],
        "cost": round(s["actual"], 2), "saved": round(s["saved"], 2), "output": s["output"],
        "turns": s["turns"], "durationMs": s["durationMs"], "firstPrompt": s["firstPrompt"],
    } for s in top]

    pr_count = len(shipped)
    return {
        "totals": {
            "spend": round(spend, 2),
            "saved": round(saved, 2),
            "wouldBe": round(spend + saved, 2),
            "savedPct": round(100 * saved / (spend + saved), 1) if (spend + saved) else 0,
            "output": output,
            "prompt": prompt,
            "sessions": len(sessions),
            "projects": len(project_rows),
            "prs": pr_count,
            "costPerPr": round(spend / pr_count, 2) if pr_count else None,
        },
        "byProject": project_rows,
        "byDay": days,
        "shipped": shipped[:40],
        "topSessions": top_sessions,
    }


def build_ledger() -> dict[str, Any]:
    return _build(_global_signature())

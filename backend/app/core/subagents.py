"""Subagents — the hidden cost.

When the main agent spawns an `Agent`/`Task`, that subagent runs its own full
session under `<session>/subagents/agent-<id>.jsonl` (+ a `.meta.json` linking it
to the spawning tool_use). The main transcript only ever sees the subagent's final
summary, so its real token/compute cost is invisible there. This surfaces it.
"""

from __future__ import annotations

from datetime import datetime
from typing import Any

import orjson

from . import paths
from .economics import compute_economics
from .parser import ParsedSession, parse_session


def _span_ms(session: ParsedSession) -> int:
    times = [
        r.get("timestamp")
        for r in session.records
        if r.get("type") in ("user", "assistant") and r.get("timestamp")
    ]
    parsed = []
    for t in times:
        try:
            parsed.append(datetime.fromisoformat(t.replace("Z", "+00:00")).timestamp() * 1000)
        except ValueError:
            continue
    return round(max(parsed) - min(parsed)) if len(parsed) >= 2 else 0


def _tool_calls(session: ParsedSession) -> int:
    n = 0
    for r in session.records:
        if r.get("type") == "assistant":
            for b in r.get("message", {}).get("content", []) or []:
                if isinstance(b, dict) and b.get("type") == "tool_use":
                    n += 1
    return n


def _first_user_prompt(session: ParsedSession) -> str | None:
    for r in session.records:
        if r.get("type") == "user":
            c = r.get("message", {}).get("content")
            if isinstance(c, str) and c.strip():
                return c.strip()[:200]
            if isinstance(c, list):
                for b in c:
                    if isinstance(b, dict) and b.get("type") == "text" and (b.get("text") or "").strip():
                        return b["text"].strip()[:200]
    return None


def load_subagents(project_id: str, session_id: str) -> dict[str, Any]:
    project_dir = paths.project_dir_for_id(project_id)
    sub_dir = paths.subagents_dir(project_dir, session_id)
    return report_for_subdir(sub_dir, session_id)


def report_for_subdir(sub_dir, session_id: str) -> dict[str, Any]:
    agents: list[dict[str, Any]] = []
    if not sub_dir.is_dir():
        return {"sessionId": session_id, "subagents": [], "totals": _empty_totals()}

    for jsonl_path in sorted(sub_dir.glob("agent-*.jsonl")):
        meta_path = jsonl_path.with_suffix(".meta.json")
        meta: dict[str, Any] = {}
        if meta_path.is_file():
            try:
                meta = orjson.loads(meta_path.read_bytes())
            except (orjson.JSONDecodeError, OSError):
                meta = {}
        try:
            sub = parse_session(jsonl_path)
        except OSError:
            continue
        if not sub.turns:
            continue
        econ = compute_economics(sub)
        peak = max((t.prompt_tokens for t in sub.turns), default=0)
        agents.append({
            "agentId": jsonl_path.stem,
            "agentType": meta.get("agentType") or "agent",
            "description": meta.get("description") or _first_user_prompt(sub),
            "toolUseId": meta.get("toolUseId"),
            "model": sub.models[0] if sub.models else None,
            "turnCount": len(sub.turns),
            "peakContext": peak,
            "outputTokens": econ["tokens"]["output"],
            "toolCalls": _tool_calls(sub),
            "costUsd": econ["totalCostUsd"],
            "durationMs": _span_ms(sub),
        })

    agents.sort(key=lambda a: a["costUsd"], reverse=True)
    totals = {
        "count": len(agents),
        "costUsd": round(sum(a["costUsd"] for a in agents), 4),
        "outputTokens": sum(a["outputTokens"] for a in agents),
        "toolCalls": sum(a["toolCalls"] for a in agents),
    }
    return {"sessionId": session_id, "subagents": agents, "totals": totals}


def _empty_totals() -> dict[str, Any]:
    return {"count": 0, "costUsd": 0.0, "outputTokens": 0, "toolCalls": 0}

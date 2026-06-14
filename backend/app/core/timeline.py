"""Tool-call timeline + rabbit-hole detection.

Pairs each assistant `tool_use` with the `tool_result` that answered it (via
tool_use_id) and derives a duration from their timestamps. A run of the same tool
back-to-back is flagged as a possible "rabbit hole" (an exploration loop).
"""

from __future__ import annotations

from datetime import datetime
from typing import Any

from .parser import ParsedSession

# A run of >= this many identical tools in a row is a rabbit hole.
RABBIT_RUN = 5
# Tools whose repeated use signals exploration (read-only discovery).
EXPLORE_TOOLS = {"Read", "Grep", "Glob", "Bash", "ToolSearch"}


def _ts_ms(iso: str | None) -> float | None:
    if not iso:
        return None
    try:
        return datetime.fromisoformat(iso.replace("Z", "+00:00")).timestamp() * 1000
    except ValueError:
        return None


def _target(tool_input: Any) -> str | None:
    if not isinstance(tool_input, dict):
        return None
    for key in ("file_path", "path", "command", "pattern", "url", "query", "description"):
        val = tool_input.get(key)
        if isinstance(val, str) and val.strip():
            return val.strip()[:100]
    return None


def _result_index(session: ParsedSession) -> dict[str, dict[str, Any]]:
    """tool_use_id -> {endMs, isError} from the user tool_result messages."""
    out: dict[str, dict[str, Any]] = {}
    for r in session.records:
        if r.get("type") != "user":
            continue
        content = r.get("message", {}).get("content")
        if not isinstance(content, list):
            continue
        end = _ts_ms(r.get("timestamp"))
        for block in content:
            if isinstance(block, dict) and block.get("type") == "tool_result":
                tid = block.get("tool_use_id")
                if tid:
                    out[tid] = {"endMs": end, "isError": bool(block.get("is_error"))}
    return out


def _detect_rabbit_holes(events: list[dict[str, Any]]) -> list[dict[str, Any]]:
    holes: list[dict[str, Any]] = []
    i = 0
    n = len(events)
    while i < n:
        j = i
        while j + 1 < n and events[j + 1]["tool"] == events[i]["tool"]:
            j += 1
        run = j - i + 1
        if run >= RABBIT_RUN:
            span = events[i : j + 1]
            holes.append({
                "tool": events[i]["tool"],
                "count": run,
                "startIndex": i,
                "endIndex": j,
                "totalMs": round(sum(e["durationMs"] or 0 for e in span)),
                "explore": events[i]["tool"] in EXPLORE_TOOLS,
            })
        i = j + 1
    return holes


def build_timeline(session: ParsedSession) -> dict[str, Any]:
    results = _result_index(session)
    raw: list[dict[str, Any]] = []
    for r in session.records:
        if r.get("type") != "assistant":
            continue
        for block in r.get("message", {}).get("content", []) or []:
            if not isinstance(block, dict) or block.get("type") != "tool_use":
                continue
            start = _ts_ms(r.get("timestamp"))
            res = results.get(block.get("id"), {})
            end = res.get("endMs")
            raw.append({
                "tool": block.get("name") or "tool",
                "target": _target(block.get("input")),
                "startMs": start,
                "endMs": end,
                "isError": res.get("isError", False),
            })

    raw = [e for e in raw if e["startMs"] is not None]
    raw.sort(key=lambda e: e["startMs"])
    origin = raw[0]["startMs"] if raw else 0

    events: list[dict[str, Any]] = []
    counts: dict[str, int] = {}
    total_ms = 0.0
    for i, e in enumerate(raw):
        dur = (e["endMs"] - e["startMs"]) if e["endMs"] else 0
        dur = max(0, round(dur))
        total_ms += dur
        counts[e["tool"]] = counts.get(e["tool"], 0) + 1
        events.append({
            "index": i,
            "tool": e["tool"],
            "target": e["target"],
            "offsetMs": round(e["startMs"] - origin),
            "durationMs": dur,
            "isError": e["isError"],
        })

    return {
        "sessionId": session.session_id,
        "events": events,
        "rabbitHoles": _detect_rabbit_holes(events),
        "toolCounts": counts,
        "totalToolMs": round(total_ms),
        "spanMs": round(raw[-1]["startMs"] - origin) if raw else 0,
    }

"""Error Intelligence — what keeps breaking, and the fix that worked.

Mines a project's transcripts for failed tool calls, normalizes each error into a
signature (paths/numbers/hashes stripped), and clusters them across sessions. For
each recurring error it also surfaces the resolution: the command that most often
succeeded right after that error — your own bug→fix knowledge base, recovered.
"""

from __future__ import annotations

import re
from functools import lru_cache
from pathlib import Path
from typing import Any

from . import jsonl, paths

_ERR_LINE = re.compile(
    r"(?i)(error|exception|failed|traceback|not found|cannot|denied|fatal|"
    r"no such|undefined|unresolved|refused|timed out|conflict|missing)"
)
_NORM = [
    (re.compile(r"/[^\s:'\"]+"), "<path>"),
    (re.compile(r"0x[0-9a-fA-F]+"), "<hex>"),
    (re.compile(r"\b[0-9a-f]{7,40}\b"), "<hash>"),
    (re.compile(r"\b\d+\b"), "N"),
    (re.compile(r"\s+"), " "),
]


def _signature(content: str) -> tuple[str, str] | None:
    """Return (normalized_signature, sample_raw_line) from an error blob."""
    for line in content.splitlines():
        line = line.strip()
        if len(line) < 6 or not _ERR_LINE.search(line):
            continue
        sig = line
        for pat, repl in _NORM:
            sig = pat.sub(repl, sig)
        return sig.strip()[:120], line[:160]
    return None


def _norm_cmd(cmd: str) -> str:
    c = cmd.strip().split("\n", 1)[0].strip()
    c = re.sub(r'"[^"]*"|\'[^\']*\'', "…", c)
    return " ".join(c.split()[:4])


def _ordered_tool_events(transcript: Path) -> list[dict[str, Any]]:
    """Tool calls in order with name, command, error flag, and result content."""
    pending: dict[str, dict[str, Any]] = {}
    events: list[dict[str, Any]] = []
    for obj in jsonl.iter_records(transcript):
        t = obj.get("type")
        if t == "assistant":
            for b in obj.get("message", {}).get("content", []) or []:
                if isinstance(b, dict) and b.get("type") == "tool_use":
                    inp = b.get("input") or {}
                    pending[b.get("id")] = {"name": b.get("name"), "command": inp.get("command") or ""}
        elif t == "user":
            content = obj.get("message", {}).get("content")
            if not isinstance(content, list):
                continue
            for b in content:
                if not isinstance(b, dict) or b.get("type") != "tool_result":
                    continue
                meta = pending.pop(b.get("tool_use_id"), {"name": "tool", "command": ""})
                raw = b.get("content")
                if isinstance(raw, str):
                    text = raw
                elif isinstance(raw, list):
                    text = "\n".join(
                        x.get("text") or "" for x in raw
                        if isinstance(x, dict) and x.get("type") == "text"
                    )
                else:
                    text = ""
                events.append({
                    "name": meta["name"], "command": meta["command"],
                    "isError": bool(b.get("is_error")), "content": text or "",
                })
    return events


def _signature_key(project_dir: Path) -> tuple:
    return tuple(sorted((f.name, f.stat().st_mtime_ns)
                        for f in paths.session_jsonl_files(project_dir)))


@lru_cache(maxsize=8)
def _analyze_cached(project_dir_str: str, _sig: tuple) -> dict[str, Any]:
    project_dir = Path(project_dir_str)
    groups: dict[str, dict[str, Any]] = {}

    for transcript in paths.session_jsonl_files(project_dir):
        sid = transcript.stem
        events = _ordered_tool_events(transcript)
        for i, e in enumerate(events):
            if not e["isError"]:
                continue
            sig = _signature(e["content"])
            if not sig:
                continue
            key, sample = sig
            g = groups.setdefault(key, {
                "signature": key, "sample": sample, "tool": e["name"],
                "count": 0, "sessions": set(), "resolutions": {},
            })
            g["count"] += 1
            g["sessions"].add(sid)
            # resolution: next successful Bash command in this session
            for j in range(i + 1, min(i + 12, len(events))):
                nxt = events[j]
                if nxt["name"] == "Bash" and not nxt["isError"] and nxt["command"]:
                    r = _norm_cmd(nxt["command"])
                    g["resolutions"][r] = g["resolutions"].get(r, 0) + 1
                    break

    rows = []
    for g in groups.values():
        if g["count"] < 2 and len(g["sessions"]) < 2:
            continue
        res = sorted(g["resolutions"].items(), key=lambda kv: kv[1], reverse=True)
        rows.append({
            "signature": g["signature"],
            "sample": g["sample"],
            "tool": g["tool"],
            "count": g["count"],
            "sessions": len(g["sessions"]),
            "topResolution": res[0][0] if res else None,
            "topResolutionCount": res[0][1] if res else 0,
        })
    rows.sort(key=lambda r: (r["sessions"], r["count"]), reverse=True)

    return {
        "totals": {
            "recurring": len(rows),
            "occurrences": sum(r["count"] for r in rows),
        },
        "errors": rows[:30],
    }


def analyze_project(project_id: str) -> dict[str, Any]:
    project_dir = paths.project_dir_for_id(project_id)
    return {"projectId": project_id, **_analyze_cached(str(project_dir), _signature_key(project_dir))}

"""Cross-session Memoization Advisor.

The per-session Redundancy Radar finds content carried twice *within* one session.
This zooms out: across every session in a project, which files does Claude keep
re-reading? A file read fresh in 20 different sessions is paying a recurring read
tax that a few lines in CLAUDE.md (or a skill) could eliminate.

This is a deliberately *fast* scan — a single streaming pass per transcript, no tree
building and no tiktoken (char/4 token estimate) — because it touches every session
in the project. Results are cached by a signature of the sessions' mtimes.
"""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Any

from .. import config
from . import jsonl, paths

MOD_TOOLS = {"Edit", "Write", "MultiEdit", "NotebookEdit"}
CHARS_PER_TOKEN = 4
# Rough $/token for the "recurring read tax" headline (mixed models; opus-ish).
ASSUMED_INPUT_PRICE = 5.0 / 1_000_000


def _stringify_len(content: Any) -> int:
    if content is None:
        return 0
    if isinstance(content, str):
        return len(content)
    # cheap structural length without full json.dumps
    if isinstance(content, list):
        return sum(_stringify_len(x) for x in content)
    if isinstance(content, dict):
        return sum(_stringify_len(v) for v in content.values())
    return len(str(content))


def _scan_session(path: Path) -> dict[str, dict[str, Any]]:
    """One pass over a transcript → per-file-path read stats for that session."""
    # tool_use_id -> file_path (for Read); ordered events for edit-awareness
    read_path: dict[str, str] = {}
    events: list[tuple[str, str]] = []  # (kind, path) in order; kind in {read, mod}
    result_chars: dict[str, int] = {}
    read_id_order: list[str] = []

    for obj in jsonl.iter_records(path):
        t = obj.get("type")
        if t == "assistant":
            for b in obj.get("message", {}).get("content", []) or []:
                if not isinstance(b, dict) or b.get("type") != "tool_use":
                    continue
                name = b.get("name")
                inp = b.get("input") or {}
                fpath = inp.get("file_path") or inp.get("path")
                if name == "Read" and fpath:
                    read_path[b.get("id")] = fpath
                    events.append(("read", fpath))
                    read_id_order.append(b.get("id"))
                elif name in MOD_TOOLS and fpath:
                    events.append(("mod", fpath))
        elif t == "user":
            content = obj.get("message", {}).get("content")
            if isinstance(content, list):
                for b in content:
                    if isinstance(b, dict) and b.get("type") == "tool_result":
                        tid = b.get("tool_use_id")
                        if tid:
                            result_chars[tid] = _stringify_len(b.get("content"))

    # Walk read ids in order alongside events to attribute result sizes + redundancy.
    last_read: dict[str, bool] = {}
    stats: dict[str, dict[str, Any]] = {}
    rid_iter = iter(read_id_order)
    for kind, fpath in events:
        if kind == "mod":
            last_read.pop(fpath, None)
            continue
        tid = next(rid_iter, None)
        chars = result_chars.get(tid or "", 0)
        toks = chars // CHARS_PER_TOKEN
        s = stats.setdefault(fpath, {"reads": 0, "tokens": 0, "redundantReads": 0, "redundantTokens": 0})
        s["reads"] += 1
        s["tokens"] += toks
        if last_read.get(fpath):
            s["redundantReads"] += 1
            s["redundantTokens"] += toks
        last_read[fpath] = True
    return stats


def _signature(project_dir: Path) -> tuple:
    files = paths.session_jsonl_files(project_dir)
    return tuple(sorted((f.name, f.stat().st_mtime_ns) for f in files))


@lru_cache(maxsize=8)
def _analyze_cached(project_dir_str: str, _sig: tuple) -> dict[str, Any]:
    project_dir = Path(project_dir_str)
    files = paths.session_jsonl_files(project_dir)
    agg: dict[str, dict[str, Any]] = {}
    for f in files:
        try:
            per = _scan_session(f)
        except OSError:
            continue
        for fpath, s in per.items():
            a = agg.setdefault(fpath, {
                "reads": 0, "tokens": 0, "redundantReads": 0,
                "redundantTokens": 0, "sessions": 0,
            })
            a["reads"] += s["reads"]
            a["tokens"] += s["tokens"]
            a["redundantReads"] += s["redundantReads"]
            a["redundantTokens"] += s["redundantTokens"]
            a["sessions"] += 1  # this file contributed once per session

    rows = []
    for fpath, a in agg.items():
        # Only interesting if read in multiple sessions or repeatedly.
        if a["sessions"] < 2 and a["reads"] < 3:
            continue
        rows.append({
            "path": fpath,
            "label": fpath.split("/")[-1],
            "sessions": a["sessions"],
            "reads": a["reads"],
            "tokens": a["tokens"],
            "redundantReads": a["redundantReads"],
            "redundantTokens": a["redundantTokens"],
            "estCostUsd": round(a["tokens"] * ASSUMED_INPUT_PRICE, 4),
        })
    # Memoization candidates are about *recurrence*: a file pulled fresh into many
    # separate sessions benefits most from living in CLAUDE.md. Rank by spread, then
    # by the token tax it carries.
    rows.sort(key=lambda r: (r["sessions"], r["tokens"]), reverse=True)

    return {
        "sessionsScanned": len(files),
        "totals": {
            "filesTracked": len(rows),
            "totalReadTokens": sum(r["tokens"] for r in rows),
            "totalRedundantTokens": sum(r["redundantTokens"] for r in rows),
            "estCostUsd": round(sum(r["estCostUsd"] for r in rows), 2),
        },
        "files": rows[:25],
    }


def analyze_project(project_id: str) -> dict[str, Any]:
    project_dir = paths.project_dir_for_id(project_id)
    result = _analyze_cached(str(project_dir), _signature(project_dir))
    return {"projectId": project_id, **result}

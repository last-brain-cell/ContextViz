"""Cheap per-session and per-project summaries for the navigator.

Source of truth, in order of preference:
  1. sessions-index.json in the project dir (Claude Code maintains this) — gives
     firstPrompt, messageCount, created/modified, gitBranch, isSidechain for free.
  2. A light scan of the .jsonl file when a session is missing from the index —
     we read only the first user prompt and stat the file, never the whole thing.

These are deliberately cheap: session .jsonl files reach multiple MB, so the
navigator must never fully parse them.
"""

from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import orjson

from ..core import paths


def _iso_from_mtime(mtime: float) -> str:
    return datetime.fromtimestamp(mtime, tz=timezone.utc).isoformat()


def _read_index(project_dir: Path) -> dict[str, dict[str, Any]]:
    """Return {sessionId: entry} from sessions-index.json, or {} if absent/bad."""
    index_path = paths.sessions_index_file(project_dir)
    if not index_path.is_file():
        return {}
    try:
        data = orjson.loads(index_path.read_bytes())
    except (orjson.JSONDecodeError, OSError):
        return {}
    out: dict[str, dict[str, Any]] = {}
    for entry in data.get("entries", []):
        sid = entry.get("sessionId")
        if sid:
            out[sid] = entry
    return out


def _first_prompt_from_file(jsonl_path: Path, max_lines: int = 80) -> str | None:
    """Scan the first lines of a transcript for the first human-typed prompt."""
    try:
        with jsonl_path.open("rb") as fh:
            for _ in range(max_lines):
                line = fh.readline()
                if not line:
                    break
                try:
                    obj = orjson.loads(line)
                except orjson.JSONDecodeError:
                    continue
                if obj.get("type") != "user" or obj.get("isSidechain"):
                    continue
                content = obj.get("message", {}).get("content")
                if isinstance(content, str) and content.strip():
                    return content.strip()
                if isinstance(content, list):
                    for block in content:
                        if isinstance(block, dict) and block.get("type") == "text":
                            text = (block.get("text") or "").strip()
                            if text:
                                return text
    except OSError:
        return None
    return None


def summarize_session(project_dir: Path, jsonl_path: Path,
                      index: dict[str, dict[str, Any]]) -> dict[str, Any]:
    session_id = jsonl_path.stem
    stat = jsonl_path.stat()
    entry = index.get(session_id, {})
    first_prompt = entry.get("firstPrompt") or _first_prompt_from_file(jsonl_path)
    return {
        "sessionId": session_id,
        "firstPrompt": first_prompt,
        "messageCount": entry.get("messageCount"),
        "created": entry.get("created"),
        "modified": entry.get("modified") or _iso_from_mtime(stat.st_mtime),
        "gitBranch": entry.get("gitBranch") or None,
        "isSidechain": bool(entry.get("isSidechain", False)),
        "sizeBytes": stat.st_size,
    }


def list_sessions(project_dir: Path) -> list[dict[str, Any]]:
    index = _read_index(project_dir)
    sessions = [
        summarize_session(project_dir, f, index)
        for f in paths.session_jsonl_files(project_dir)
    ]
    sessions.sort(key=lambda s: s.get("modified") or "", reverse=True)
    return sessions

"""Locating and identifying Claude Code project/session files on disk.

Claude Code stores each project under ~/.claude/projects/<encoded-name>, where the
encoded name is the absolute project path with every "/" replaced by "-". That
encoding is lossy (a literal "-" is indistinguishable from a "/"), so for the *real*
path we prefer authoritative sources — sessions-index.json's "originalPath" or a
session line's `cwd` — and fall back to a best-effort decode only when needed.

Project ids exposed over the API are base64url encodings of the on-disk directory
name, so they survive URL path segments regardless of their contents.
"""

from __future__ import annotations

import base64
from pathlib import Path

from .. import config


def encode_project_id(dir_name: str) -> str:
    return base64.urlsafe_b64encode(dir_name.encode("utf-8")).decode("ascii").rstrip("=")


def decode_project_id(project_id: str) -> str:
    pad = "=" * (-len(project_id) % 4)
    return base64.urlsafe_b64decode((project_id + pad).encode("ascii")).decode("utf-8")


def best_effort_decode_path(dir_name: str) -> str:
    """Reverse the "/"->"-" encoding. Lossy; used only as a last resort label."""
    if dir_name == "-":
        return "/"
    return dir_name.replace("-", "/")


def project_dir_for_id(project_id: str) -> Path:
    return config.projects_dir() / decode_project_id(project_id)


def list_project_dirs() -> list[Path]:
    root = config.projects_dir()
    if not root.is_dir():
        return []
    return sorted((p for p in root.iterdir() if p.is_dir()), key=lambda p: p.name)


def session_file(project_dir: Path, session_id: str) -> Path:
    return project_dir / f"{session_id}.jsonl"


def session_jsonl_files(project_dir: Path) -> list[Path]:
    return sorted(project_dir.glob("*.jsonl"))


def subagents_dir(project_dir: Path, session_id: str) -> Path:
    return project_dir / session_id / "subagents"


def tool_results_dir(project_dir: Path, session_id: str) -> Path:
    return project_dir / session_id / "tool-results"


def sessions_index_file(project_dir: Path) -> Path:
    return project_dir / "sessions-index.json"


def file_history_dir(session_id: str) -> Path:
    """Claude's per-edit file backups, keyed by session id (not project)."""
    return config.claude_home() / "file-history" / session_id

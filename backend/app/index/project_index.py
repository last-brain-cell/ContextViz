"""Enumerate Claude Code projects under ~/.claude/projects.

Each subdirectory is one project. We expose a stable base64url id, the real
filesystem path (resolved authoritatively where possible), a human label, a
session count, and the most-recent activity timestamp.
"""

from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import orjson

from ..core import paths


def _resolve_real_path(project_dir: Path) -> str:
    """Prefer authoritative sources for the project's real path; decode as fallback."""
    index_path = paths.sessions_index_file(project_dir)
    if index_path.is_file():
        try:
            data = orjson.loads(index_path.read_bytes())
            original = data.get("originalPath")
            if original:
                return original
            entries = data.get("entries")
            if entries and entries[0].get("projectPath"):
                return entries[0]["projectPath"]
        except (orjson.JSONDecodeError, OSError):
            pass
    return paths.best_effort_decode_path(project_dir.name)


def _last_modified(project_dir: Path, jsonl_files: list[Path]) -> str | None:
    mtimes = [f.stat().st_mtime for f in jsonl_files]
    if not mtimes:
        return None
    return datetime.fromtimestamp(max(mtimes), tz=timezone.utc).isoformat()


def summarize_project(project_dir: Path) -> dict[str, Any] | None:
    jsonl_files = paths.session_jsonl_files(project_dir)
    if not jsonl_files:
        return None
    real_path = _resolve_real_path(project_dir)
    label = Path(real_path).name or real_path
    return {
        "id": paths.encode_project_id(project_dir.name),
        "dirName": project_dir.name,
        "path": real_path,
        "label": label,
        "sessionCount": len(jsonl_files),
        "lastModified": _last_modified(project_dir, jsonl_files),
    }


def list_projects() -> list[dict[str, Any]]:
    projects = [
        summary
        for project_dir in paths.list_project_dirs()
        if (summary := summarize_project(project_dir)) is not None
    ]
    projects.sort(key=lambda p: p.get("lastModified") or "", reverse=True)
    return projects

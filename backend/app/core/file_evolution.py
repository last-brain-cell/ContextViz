"""Cross-session File Evolution.

The File Time Machine recovers a file's versions within one session. This stitches
every version of a single file across *all* sessions in a project into one
chronological timeline — the complete AI-edit history of that file, beyond any
single session and beyond git.

Backups are keyed by session, and the backup hash for a path can differ per session,
so we build a path -> [{sessionId, hash, versions}] index by reading each session's
transcript snapshots and globbing its file-history dir. Cached per project signature.
"""

from __future__ import annotations

import difflib
from functools import lru_cache
from pathlib import Path
from typing import Any

from . import filehistory, jsonl, paths


def _session_path_hashes(transcript: Path) -> dict[str, str]:
    out: dict[str, str] = {}
    for obj in jsonl.iter_records(transcript):
        if obj.get("type") != "file-history-snapshot":
            continue
        for fpath, info in obj.get("snapshot", {}).get("trackedFileBackups", {}).items():
            name = info.get("backupFileName")
            if name and "@v" in name:
                out[fpath] = name.split("@v")[0]
    return out


def _build_index(project_dir: Path) -> dict[str, list[dict[str, Any]]]:
    index: dict[str, list[dict[str, Any]]] = {}
    for transcript in paths.session_jsonl_files(project_dir):
        sid = transcript.stem
        path_hash = _session_path_hashes(transcript)
        if not path_hash:
            continue
        hist = paths.file_history_dir(sid)
        if not hist.is_dir():
            continue
        for fpath, file_hash in path_hash.items():
            versions = []
            for f in hist.glob(f"{file_hash}@v*"):
                suffix = f.name.split("@v")[-1]
                if not suffix.isdigit():
                    continue
                try:
                    st = f.stat()
                except OSError:
                    continue
                versions.append({
                    "version": int(suffix),
                    "bytes": st.st_size,
                    "mtimeMs": round(st.st_mtime * 1000),
                })
            if not versions:
                continue
            versions.sort(key=lambda v: v["version"])
            index.setdefault(fpath, []).append(
                {"sessionId": sid, "hash": file_hash, "versions": versions}
            )
    return index


def _signature(project_dir: Path) -> tuple:
    return tuple(sorted((f.name, f.stat().st_mtime_ns)
                        for f in paths.session_jsonl_files(project_dir)))


@lru_cache(maxsize=8)
def _index_cached(project_dir_str: str, _sig: tuple) -> dict[str, list[dict[str, Any]]]:
    return _build_index(Path(project_dir_str))


def _index(project_id: str) -> dict[str, list[dict[str, Any]]]:
    project_dir = paths.project_dir_for_id(project_id)
    return _index_cached(str(project_dir), _signature(project_dir))


def file_list(project_id: str) -> dict[str, Any]:
    idx = _index(project_id)
    rows = []
    for path, entries in idx.items():
        total_versions = sum(len(e["versions"]) for e in entries)
        last = max((v["mtimeMs"] for e in entries for v in e["versions"]), default=0)
        rows.append({
            "path": path,
            "label": path.split("/")[-1],
            "sessions": len(entries),
            "versions": total_versions,
            "lastMs": last,
        })
    # Interesting = edited in multiple sessions, or multiple times.
    rows = [r for r in rows if r["sessions"] >= 2 or r["versions"] >= 2]
    rows.sort(key=lambda r: (r["sessions"], r["versions"]), reverse=True)
    return {"projectId": project_id, "files": rows[:100]}


def evolution(project_id: str, path: str) -> dict[str, Any]:
    entries = _index(project_id).get(path, [])
    timeline = []
    for e in entries:
        for v in e["versions"]:
            timeline.append({
                "sessionId": e["sessionId"],
                "sessionShort": e["sessionId"][:8],
                "hash": e["hash"],
                "version": v["version"],
                "bytes": v["bytes"],
                "mtimeMs": v["mtimeMs"],
            })
    timeline.sort(key=lambda x: x["mtimeMs"])
    for i, t in enumerate(timeline):
        t["step"] = i
    return {
        "projectId": project_id,
        "path": path,
        "label": path.split("/")[-1],
        "sessions": len(entries),
        "totalVersions": len(timeline),
        "timeline": timeline,
    }


def cross_diff(a: tuple[str, str, int], b: tuple[str, str, int]) -> dict[str, Any]:
    old = filehistory.version_content(*a) or ""
    new = filehistory.version_content(*b) or ""
    diff = list(difflib.unified_diff(
        old.splitlines(), new.splitlines(),
        fromfile=f"{a[0][:8]}@v{a[2]}", tofile=f"{b[0][:8]}@v{b[2]}", lineterm="", n=3,
    ))
    added = sum(1 for ln in diff if ln.startswith("+") and not ln.startswith("+++"))
    removed = sum(1 for ln in diff if ln.startswith("-") and not ln.startswith("---"))
    return {"added": added, "removed": removed, "diff": diff}

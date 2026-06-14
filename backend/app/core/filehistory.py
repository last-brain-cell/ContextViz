"""File Time Machine.

Before Claude Code edits a file it snapshots the prior content into
``~/.claude/file-history/<session>/<hash>@v<n>``. The transcript's
``file-history-snapshot`` lines map each real file path to its backup hash
(``trackedFileBackups[path].backupFileName == "<hash>@vN"``).

So we can reconstruct, for any session, every file Claude touched and the exact
content at every version it saved — including intermediate states that were never
committed to git. This module reads those backups, diffs versions, and (on explicit
request) restores a chosen version back to disk.
"""

from __future__ import annotations

import difflib
from pathlib import Path
from typing import Any

from . import jsonl, paths


def _path_to_hash(project_dir: Path, session_id: str) -> dict[str, str]:
    """Map each tracked file path -> its backup hash, from the transcript."""
    transcript = paths.session_file(project_dir, session_id)
    mapping: dict[str, str] = {}
    if not transcript.is_file():
        return mapping
    for obj in jsonl.iter_records(transcript):
        if obj.get("type") != "file-history-snapshot":
            continue
        backups = obj.get("snapshot", {}).get("trackedFileBackups", {})
        for fpath, info in backups.items():
            name = info.get("backupFileName")
            if name and "@v" in name:
                mapping[fpath] = name.split("@v")[0]
    return mapping


def _versions_on_disk(hist_dir: Path, file_hash: str) -> list[int]:
    versions: list[int] = []
    for f in hist_dir.glob(f"{file_hash}@v*"):
        suffix = f.name.split("@v")[-1]
        if suffix.isdigit():
            versions.append(int(suffix))
    return sorted(versions)


def _read_version(hist_dir: Path, file_hash: str, version: int) -> str | None:
    f = hist_dir / f"{file_hash}@v{version}"
    if not f.is_file():
        return None
    try:
        return f.read_text(errors="replace")
    except OSError:
        return None


def _diff_stats(old: str, new: str) -> tuple[int, int]:
    added = removed = 0
    for line in difflib.unified_diff(old.splitlines(), new.splitlines(), n=0):
        if line.startswith("+") and not line.startswith("+++"):
            added += 1
        elif line.startswith("-") and not line.startswith("---"):
            removed += 1
    return added, removed


def changeset(project_dir: Path, session_id: str) -> dict[str, Any]:
    """Every file Claude edited this session, with its versions and net line delta."""
    hist_dir = paths.file_history_dir(session_id)
    mapping = _path_to_hash(project_dir, session_id)
    files: list[dict[str, Any]] = []

    if hist_dir.is_dir():
        for fpath, file_hash in mapping.items():
            versions = _versions_on_disk(hist_dir, file_hash)
            if not versions:
                continue
            first = _read_version(hist_dir, file_hash, versions[0]) or ""
            last = _read_version(hist_dir, file_hash, versions[-1]) or ""
            added, removed = _diff_stats(first, last)
            vmeta = []
            for v in versions:
                vf = hist_dir / f"{file_hash}@v{v}"
                try:
                    stat = vf.stat()
                    vmeta.append({"version": v, "bytes": stat.st_size,
                                  "mtimeMs": round(stat.st_mtime * 1000)})
                except OSError:
                    continue
            files.append({
                "path": fpath,
                "label": fpath.split("/")[-1],
                "hash": file_hash,
                "versionCount": len(versions),
                "versions": vmeta,
                "added": added,
                "removed": removed,
                "currentExists": Path(fpath).is_file(),
            })

    files.sort(key=lambda f: f["added"] + f["removed"], reverse=True)
    return {
        "sessionId": session_id,
        "files": files,
        "totals": {
            "filesTouched": len(files),
            "added": sum(f["added"] for f in files),
            "removed": sum(f["removed"] for f in files),
        },
    }


def version_content(session_id: str, file_hash: str, version: int) -> str | None:
    return _read_version(paths.file_history_dir(session_id), file_hash, version)


def session_patch(project_dir: Path, session_id: str) -> str:
    """A git-style unified .patch of the whole session: first→last version per file."""
    hist = paths.file_history_dir(session_id)
    cs = changeset(project_dir, session_id)
    blocks: list[str] = []
    for f in cs["files"]:
        first = _read_version(hist, f["hash"], f["versions"][0]["version"]) or ""
        last = _read_version(hist, f["hash"], f["versions"][-1]["version"]) or ""
        rel = f["path"].lstrip("/")
        a, b = f"a/{rel}", f"b/{rel}"
        body = list(difflib.unified_diff(
            first.splitlines(), last.splitlines(), fromfile=a, tofile=b, lineterm="", n=3,
        ))
        if body:
            blocks.append(f"diff --git {a} {b}\n" + "\n".join(body))
    return ("\n".join(blocks) + "\n") if blocks else ""


def version_diff(session_id: str, file_hash: str, from_v: int, to_v: int) -> dict[str, Any]:
    hist_dir = paths.file_history_dir(session_id)
    old = _read_version(hist_dir, file_hash, from_v) or ""
    new = _read_version(hist_dir, file_hash, to_v) or ""
    diff = list(difflib.unified_diff(
        old.splitlines(), new.splitlines(),
        fromfile=f"v{from_v}", tofile=f"v{to_v}", lineterm="", n=3,
    ))
    added, removed = _diff_stats(old, new)
    return {"fromV": from_v, "toV": to_v, "added": added, "removed": removed, "diff": diff}


def restore(project_dir: Path, session_id: str, target_path: str, file_hash: str,
            version: int) -> dict[str, Any]:
    """Write a backed-up version back to its original path. Guarded: the path must
    be one this session actually tracked, and we re-derive the hash from the
    transcript rather than trusting the caller."""
    mapping = _path_to_hash(project_dir, session_id)
    expected = mapping.get(target_path)
    if expected is None:
        raise ValueError("path not tracked in this session")
    if expected != file_hash:
        raise ValueError("hash mismatch for path")
    content = _read_version(paths.file_history_dir(session_id), file_hash, version)
    if content is None:
        raise ValueError("version not found")
    dest = Path(target_path)
    if not dest.parent.is_dir():
        raise ValueError("destination directory does not exist")
    dest.write_text(content)
    return {"restored": target_path, "version": version, "bytes": len(content)}

"""Feature / PR Autopsy — the full story behind a shipped PR.

Given a PR number, find every session that worked toward it (via `pr-link`) and
reconstruct what it took: total cost, calendar span, contributing sessions, files
changed, errors hit, and rabbit holes. The founder's "what did this feature cost"
and the dev's postmortem in one view.
"""

from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from .. import config
from . import filehistory, jsonl, paths, timeline
from .parser import parse_session


def _ts_ms(iso: str | None) -> float | None:
    if not iso:
        return None
    try:
        return datetime.fromisoformat(iso.replace("Z", "+00:00")).timestamp() * 1000
    except ValueError:
        return None


def _quick_session(transcript: Path, pr_number: int) -> dict[str, Any] | None:
    """Single pass: does this session reference the PR? + cost/errors/timespan."""
    refers = False
    pr_url = repo = None
    actual = 0.0
    errors = turns = 0
    first_ms = last_ms = None
    first_prompt = None
    models: list[str] = []

    for obj in jsonl.iter_records(transcript):
        t = obj.get("type")
        ts = _ts_ms(obj.get("timestamp"))
        if ts is not None:
            first_ms = ts if first_ms is None else min(first_ms, ts)
            last_ms = ts if last_ms is None else max(last_ms, ts)
        if t == "pr-link" and obj.get("prNumber") == pr_number:
            refers = True
            pr_url = obj.get("prUrl")
            repo = obj.get("prRepository")
        elif t == "assistant":
            msg = obj.get("message", {})
            u = msg.get("usage")
            if not u:
                continue
            turns += 1
            m = msg.get("model")
            if m and m not in models:
                models.append(m)
            p = config.pricing_for(m)
            ip, op = p["input"] / 1e6, p["output"] / 1e6
            actual += (int(u.get("input_tokens", 0) or 0) * ip
                       + int(u.get("cache_creation_input_tokens", 0) or 0) * ip * config.CACHE_WRITE_5M_MULT
                       + int(u.get("cache_read_input_tokens", 0) or 0) * ip * config.CACHE_READ_MULT
                       + int(u.get("output_tokens", 0) or 0) * op)
        elif t == "user":
            content = obj.get("message", {}).get("content")
            if isinstance(content, list):
                for b in content:
                    if isinstance(b, dict) and b.get("type") == "tool_result" and b.get("is_error"):
                        errors += 1
            if first_prompt is None and isinstance(content, str) and content.strip():
                first_prompt = content.strip()[:160]

    if not refers:
        return None
    return {
        "sessionId": transcript.stem, "sessionShort": transcript.stem[:8],
        "prUrl": pr_url, "repo": repo, "cost": round(actual, 2), "errors": errors,
        "turns": turns, "firstMs": round(first_ms) if first_ms else None,
        "lastMs": round(last_ms) if last_ms else None, "firstPrompt": first_prompt,
        "models": models,
    }


def autopsy(project_id: str, pr_number: int) -> dict[str, Any] | None:
    project_dir = paths.project_dir_for_id(project_id)
    contributing = []
    for transcript in paths.session_jsonl_files(project_dir):
        rec = _quick_session(transcript, pr_number)
        if rec:
            contributing.append(rec)
    if not contributing:
        return None

    contributing.sort(key=lambda s: s.get("firstMs") or 0)

    # Files + rabbit holes from the contributing sessions (heavier; few sessions).
    files: dict[str, dict[str, Any]] = {}
    rabbit_holes = 0
    for s in contributing:
        try:
            cs = filehistory.changeset(project_dir, s["sessionId"])
            for f in cs["files"]:
                e = files.setdefault(f["path"], {"path": f["path"], "label": f["label"], "added": 0, "removed": 0})
                e["added"] += f["added"]
                e["removed"] += f["removed"]
        except OSError:
            pass
        try:
            tl = timeline.build_timeline(parse_session(project_dir / f"{s['sessionId']}.jsonl"))
            rabbit_holes += len([h for h in tl["rabbitHoles"] if h["explore"]])
        except OSError:
            pass

    file_rows = sorted(files.values(), key=lambda f: f["added"] + f["removed"], reverse=True)
    first_ms = min((s["firstMs"] for s in contributing if s["firstMs"]), default=None)
    last_ms = max((s["lastMs"] for s in contributing if s["lastMs"]), default=None)
    span_days = round((last_ms - first_ms) / 86_400_000, 1) if first_ms and last_ms else 0

    pr_url = next((s["prUrl"] for s in contributing if s["prUrl"]), None)
    repo = next((s["repo"] for s in contributing if s["repo"]), None)

    return {
        "projectId": project_id,
        "prNumber": pr_number,
        "prUrl": pr_url,
        "repo": repo,
        "totals": {
            "cost": round(sum(s["cost"] for s in contributing), 2),
            "sessions": len(contributing),
            "spanDays": span_days,
            "errors": sum(s["errors"] for s in contributing),
            "turns": sum(s["turns"] for s in contributing),
            "filesChanged": len(file_rows),
            "added": sum(f["added"] for f in file_rows),
            "removed": sum(f["removed"] for f in file_rows),
            "rabbitHoles": rabbit_holes,
            "firstMs": first_ms,
            "lastMs": last_ms,
        },
        "sessions": contributing,
        "files": file_rows[:40],
    }

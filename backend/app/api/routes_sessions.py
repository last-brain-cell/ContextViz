"""Session detail (scrubber stops) and the Context X-ray endpoint."""

from __future__ import annotations

import asyncio
from typing import Any, AsyncIterator

from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import PlainTextResponse, StreamingResponse

from pydantic import BaseModel

from .. import config
from ..core import (
    economics,
    filehistory,
    graph,
    paths,
    recommendations,
    reconstruction,
    redundancy,
    subagents,
    timeline,
)
from ..core.parser import ParsedSession, parse_session

router = APIRouter(prefix="/api", tags=["sessions"])


def _load(project_id: str, session_id: str) -> ParsedSession:
    try:
        project_dir = paths.project_dir_for_id(project_id)
    except (ValueError, UnicodeDecodeError) as exc:
        raise HTTPException(status_code=400, detail="Bad project id") from exc
    session_path = paths.session_file(project_dir, session_id)
    if not session_path.is_file():
        raise HTTPException(status_code=404, detail="Session not found")
    return parse_session(session_path)


def _first_text(content: Any) -> str | None:
    if isinstance(content, str):
        return content if content.strip() else None
    if isinstance(content, list):
        for block in content:
            if isinstance(block, dict) and block.get("type") == "text":
                t = (block.get("text") or "").strip()
                if t:
                    return t
    return None


def _label_map(session: ParsedSession) -> dict[str, str]:
    """anchor_uuid -> the human prompt that most recently preceded that turn."""
    anchors = {t.anchor_uuid for t in session.turns}
    labels: dict[str, str] = {}
    last_user = None
    for r in session.records:
        if r.get("type") == "user" and not r.get("isSidechain"):
            text = _first_text(r.get("message", {}).get("content"))
            if text:
                last_user = text
        if r.get("type") == "assistant" and r.get("uuid") in anchors:
            if last_user:
                labels[r["uuid"]] = last_user
    return labels


@router.get("/projects/{project_id}/sessions/{session_id}")
def session_detail(project_id: str, session_id: str) -> dict:
    session = _load(project_id, session_id)
    labels = _label_map(session)
    stops = []
    for i, t in enumerate(session.turns):
        label = labels.get(t.anchor_uuid)
        stops.append({
            "index": i,
            "uuid": t.anchor_uuid,
            "timestamp": t.timestamp,
            "model": t.model,
            "total": t.prompt_tokens,
            "inputTokens": t.input_tokens,
            "cacheRead": t.cache_read,
            "cacheCreation": t.cache_creation,
            "outputTokens": t.output_tokens,
            "label": (label[:140] + "…") if label and len(label) > 140 else label,
        })
    peak = max((s["total"] for s in stops), default=0)
    primary_model = session.models[0] if session.models else None
    return {
        "sessionId": session.session_id,
        "title": session.title,
        "models": session.models,
        "turnCount": len(stops),
        "peakTotal": peak,
        "contextWindow": config.effective_context_window(primary_model, peak),
        "stops": stops,
    }


@router.get("/projects/{project_id}/sessions/{session_id}/context")
def session_context(
    project_id: str,
    session_id: str,
    leaf: str = Query(..., description="anchor uuid of the turn to x-ray"),
) -> dict:
    session = _load(project_id, session_id)
    result = reconstruction.reconstruct(session, leaf)
    if result is None:
        raise HTTPException(status_code=404, detail="Turn not found in session")
    return result


@router.get("/projects/{project_id}/sessions/{session_id}/economics")
def session_economics(project_id: str, session_id: str) -> dict:
    return economics.compute_economics(_load(project_id, session_id))


@router.get("/projects/{project_id}/sessions/{session_id}/timeline")
def session_timeline(project_id: str, session_id: str) -> dict:
    return timeline.build_timeline(_load(project_id, session_id))


@router.get("/projects/{project_id}/sessions/{session_id}/subagents")
def session_subagents(project_id: str, session_id: str) -> dict:
    return subagents.load_subagents(project_id, session_id)


@router.get("/projects/{project_id}/sessions/{session_id}/redundancy")
def session_redundancy(project_id: str, session_id: str) -> dict:
    return redundancy.analyze(_load(project_id, session_id))


def _project_dir(project_id: str):
    try:
        pd = paths.project_dir_for_id(project_id)
    except (ValueError, UnicodeDecodeError) as exc:
        raise HTTPException(status_code=400, detail="Bad project id") from exc
    if not pd.is_dir():
        raise HTTPException(status_code=404, detail="Project not found")
    return pd


@router.get("/projects/{project_id}/sessions/{session_id}/filehistory")
def session_filehistory(project_id: str, session_id: str) -> dict:
    return filehistory.changeset(_project_dir(project_id), session_id)


@router.get("/projects/{project_id}/sessions/{session_id}/filehistory/patch",
            response_class=PlainTextResponse)
def session_file_patch(project_id: str, session_id: str) -> PlainTextResponse:
    patch = filehistory.session_patch(_project_dir(project_id), session_id)
    return PlainTextResponse(
        patch or "# no changes\n",
        media_type="text/x-patch",
        headers={"Content-Disposition": f'attachment; filename="{session_id[:8]}.patch"'},
    )


@router.get("/projects/{project_id}/sessions/{session_id}/filehistory/content")
def session_file_content(project_id: str, session_id: str,
                         hash: str = Query(...), version: int = Query(...)) -> dict:
    content = filehistory.version_content(session_id, hash, version)
    if content is None:
        raise HTTPException(status_code=404, detail="Version not found")
    return {"hash": hash, "version": version, "content": content}


@router.get("/projects/{project_id}/sessions/{session_id}/filehistory/diff")
def session_file_diff(project_id: str, session_id: str, hash: str = Query(...),
                      from_v: int = Query(..., alias="from"),
                      to_v: int = Query(..., alias="to")) -> dict:
    return filehistory.version_diff(session_id, hash, from_v, to_v)


class RestoreBody(BaseModel):
    path: str
    hash: str
    version: int


@router.post("/projects/{project_id}/sessions/{session_id}/filehistory/restore")
def session_file_restore(project_id: str, session_id: str, body: RestoreBody) -> dict:
    try:
        return filehistory.restore(
            _project_dir(project_id), session_id, body.path, body.hash, body.version
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/projects/{project_id}/sessions/{session_id}/events")
async def session_events(project_id: str, session_id: str) -> StreamingResponse:
    """Server-sent events: emit when the session's transcript changes on disk, so
    the UI can live-tail an in-progress session and watch the window fill up."""
    try:
        project_dir = paths.project_dir_for_id(project_id)
    except (ValueError, UnicodeDecodeError) as exc:
        raise HTTPException(status_code=400, detail="Bad project id") from exc
    session_path = paths.session_file(project_dir, session_id)

    async def stream() -> AsyncIterator[bytes]:
        last: int | None = None
        yield b": connected\n\n"
        ticks = 0
        while True:
            try:
                mtime = session_path.stat().st_mtime_ns
            except OSError:
                mtime = None
            if mtime != last:
                last = mtime
                yield f"data: {mtime}\n\n".encode()
            else:
                ticks += 1
                if ticks % 15 == 0:  # heartbeat so proxies keep the stream open
                    yield b": ping\n\n"
            await asyncio.sleep(1.0)

    return StreamingResponse(
        stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no", "Connection": "keep-alive"},
    )


@router.get("/projects/{project_id}/sessions/{session_id}/recommendations")
def session_recommendations(project_id: str, session_id: str) -> dict:
    return recommendations.generate(_load(project_id, session_id))


@router.get("/projects/{project_id}/sessions/{session_id}/graph")
def session_graph(project_id: str, session_id: str) -> dict:
    return graph.build_graph(_load(project_id, session_id))

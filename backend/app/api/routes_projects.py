"""Project + session listing endpoints."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query

from ..core import (
    error_intel,
    file_evolution,
    graph,
    paths,
    pr_autopsy,
    project_redundancy,
    security_scan,
)
from ..index import project_index, session_summary

router = APIRouter(prefix="/api", tags=["projects"])


@router.get("/projects")
def get_projects() -> dict:
    return {"projects": project_index.list_projects()}


@router.get("/projects/{project_id}/sessions")
def get_sessions(project_id: str) -> dict:
    try:
        project_dir = paths.project_dir_for_id(project_id)
    except (ValueError, UnicodeDecodeError) as exc:
        raise HTTPException(status_code=400, detail="Bad project id") from exc
    if not project_dir.is_dir():
        raise HTTPException(status_code=404, detail="Project not found")
    return {
        "projectId": project_id,
        "sessions": session_summary.list_sessions(project_dir),
    }


def _require_project(project_id: str):
    try:
        project_dir = paths.project_dir_for_id(project_id)
    except (ValueError, UnicodeDecodeError) as exc:
        raise HTTPException(status_code=400, detail="Bad project id") from exc
    if not project_dir.is_dir():
        raise HTTPException(status_code=404, detail="Project not found")
    return project_dir


@router.get("/projects/{project_id}/memoization")
def get_memoization(project_id: str) -> dict:
    _require_project(project_id)
    return project_redundancy.analyze_project(project_id)


@router.get("/projects/{project_id}/security")
def get_security(project_id: str) -> dict:
    _require_project(project_id)
    return security_scan.scan_project(project_id)


@router.get("/projects/{project_id}/errors")
def get_errors(project_id: str) -> dict:
    _require_project(project_id)
    return error_intel.analyze_project(project_id)


@router.get("/projects/{project_id}/pr/{pr_number}")
def get_pr_autopsy(project_id: str, pr_number: int) -> dict:
    _require_project(project_id)
    result = pr_autopsy.autopsy(project_id, pr_number)
    if result is None:
        raise HTTPException(status_code=404, detail="No sessions reference that PR")
    return result


@router.get("/projects/{project_id}/file-evolution/files")
def get_evolution_files(project_id: str) -> dict:
    _require_project(project_id)
    return file_evolution.file_list(project_id)


@router.get("/projects/{project_id}/file-evolution")
def get_evolution(project_id: str, path: str = Query(...)) -> dict:
    _require_project(project_id)
    return file_evolution.evolution(project_id, path)


@router.get("/projects/{project_id}/file-evolution/diff")
def get_evolution_diff(
    project_id: str,
    a_session: str = Query(...), a_hash: str = Query(...), a_ver: int = Query(...),
    b_session: str = Query(...), b_hash: str = Query(...), b_ver: int = Query(...),
) -> dict:
    _require_project(project_id)
    return file_evolution.cross_diff((a_session, a_hash, a_ver), (b_session, b_hash, b_ver))


@router.get("/projects/{project_id}/graph")
def project_graph(project_id: str) -> dict:
    project_dir = _require_project(project_id)
    return graph.build_project_graph(project_dir)

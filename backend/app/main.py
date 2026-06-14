"""ContextViz API — FastAPI entrypoint.

Dev: run `uv run uvicorn app.main:app --reload --port 8000` from backend/.
The Vite dev server proxies /api here. In production we serve the built frontend
from frontend/dist if it exists.
"""

from __future__ import annotations

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import ORJSONResponse
from fastapi.staticfiles import StaticFiles

from .api import routes_ledger, routes_projects, routes_sessions
from .core.tokens import using_tiktoken
from .server import resolve_dist

app = FastAPI(
    title="ContextViz",
    version="0.1.0",
    default_response_class=ORJSONResponse,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(routes_projects.router)
app.include_router(routes_sessions.router)
app.include_router(routes_ledger.router)


@app.get("/api/health")
def health() -> dict:
    # `using_tiktoken` lets the CI smoke test assert the bundled BPE cache loaded
    # (rather than silently falling back to the divisor heuristic).
    return {"status": "ok", "tiktoken": using_tiktoken()}


# Serve the built frontend in production, if present.
_DIST = resolve_dist()
if _DIST is not None:
    app.mount("/", StaticFiles(directory=str(_DIST), html=True), name="frontend")

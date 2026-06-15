# Contributing to ContextViz

Thanks for your interest in improving ContextViz! This is a local-first tool — it
reads your own `~/.claude` data and never sends it anywhere — so most contributions
are about parsing transcripts more accurately, surfacing new insights, or polishing
the UI.

## Getting started

The dev setup lives in the [README](README.md#run-dev). In short, two terminals:

```bash
# backend
cd backend && uv sync && uv run uvicorn app.main:app --reload --port 8000

# frontend
cd frontend && npm install && npm run dev   # http://localhost:5173
```

Point at a different data directory with `CLAUDE_HOME=/path/to/.claude`.

## Project layout

- `backend/` — FastAPI; parses the JSONL transcripts and serves the JSON API. Core
  analysis lives in `backend/app/core/`.
- `frontend/` — Vite + React + TypeScript + Tailwind v4 (visx + framer-motion).
- `desktop/` — Tauri wrapper that bundles the frozen backend.
- `site/` — static landing page deployed to GitHub Pages.

## Pull requests

1. Fork and create a feature branch.
2. Keep changes focused; match the surrounding code style.
3. If you change the API surface, update the API reference in the README.
4. Describe what you changed and how you verified it (which session/transcript shape
   you tested against). Never include real transcript contents or secrets in a PR.

## Reporting bugs

Open an issue with: your OS, how you installed (desktop / binary / PyPI), what you
expected, and what happened. Redact any private paths or transcript content.

## Security

Please report security issues privately — see [SECURITY.md](SECURITY.md).

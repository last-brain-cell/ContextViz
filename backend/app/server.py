"""ContextViz launch path.

This is the single entry point shared by three runtime modes:

* the ``contextviz`` console script (PyPI wheel),
* the frozen PyInstaller binary (install script + Tauri sidecar),
* ``python -m app.server`` during development.

It resolves bundled resources (the built frontend and the tiktoken BPE cache)
in whichever of those modes it finds itself, picks a free port, and runs
uvicorn. ``TIKTOKEN_CACHE_DIR`` is set *before* the FastAPI app (and therefore
``app.core.tokens`` → ``tiktoken``) is imported, so the bundled offline cache is
used instead of a network download.
"""

from __future__ import annotations

import argparse
import os
import socket
import sys
import threading
import webbrowser
from importlib import resources
from pathlib import Path


def _frozen_root() -> Path | None:
    """The PyInstaller extraction dir (``sys._MEIPASS``), or None if not frozen."""
    if getattr(sys, "frozen", False):
        return Path(getattr(sys, "_MEIPASS", Path(sys.executable).parent))
    return None


def resolve_dist() -> Path | None:
    """Locate the built frontend (``frontend/dist``) across all runtime modes."""
    candidates: list[Path] = []

    frozen = _frozen_root()
    if frozen is not None:
        candidates.append(frozen / "frontend" / "dist")

    # Wheel: dist is shipped inside the package as app/_frontend_dist.
    try:
        candidates.append(Path(str(resources.files("app") / "_frontend_dist")))
    except (ModuleNotFoundError, FileNotFoundError):
        pass

    # Dev tree: backend/app/server.py -> ../../../frontend/dist
    candidates.append(Path(__file__).resolve().parent.parent.parent / "frontend" / "dist")

    for path in candidates:
        if path.is_dir():
            return path
    return None


def resolve_tiktoken_cache() -> Path | None:
    """Locate the bundled tiktoken BPE cache across all runtime modes."""
    candidates: list[Path] = []

    frozen = _frozen_root()
    if frozen is not None:
        candidates.append(frozen / "tiktoken_cache")

    # Wheel: shipped inside the package as app/_tiktoken_cache.
    try:
        candidates.append(Path(str(resources.files("app") / "_tiktoken_cache")))
    except (ModuleNotFoundError, FileNotFoundError):
        pass

    # Dev tree: backend/tiktoken_cache
    candidates.append(Path(__file__).resolve().parent.parent / "tiktoken_cache")

    for path in candidates:
        if path.is_dir() and any(path.iterdir()):
            return path
    return None


def pick_port() -> int:
    """Ask the OS for a free loopback port."""
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def _watch_stdin_eof() -> None:
    """Exit when our parent closes stdin.

    Tauri spawns the frozen binary as a sidecar and closes the pipe when the app
    window is destroyed. Blocking on stdin and exiting on EOF is the most
    reliable cross-platform way to avoid a lingering backend process (PyInstaller
    one-file children can otherwise survive a plain ``child.kill()`` on Windows).
    """
    try:
        sys.stdin.read()
    except Exception:
        pass
    os._exit(0)


def run(
    host: str = "127.0.0.1",
    port: int | None = None,
    *,
    open_browser: bool = True,
    print_port: bool = False,
    watch_stdin: bool = False,
) -> None:
    # Must happen BEFORE importing app.main (which imports tiktoken).
    cache = resolve_tiktoken_cache()
    if cache is not None:
        if _frozen_root() is not None:
            # Hard-set in the frozen binary so it can never touch the network.
            os.environ["TIKTOKEN_CACHE_DIR"] = str(cache)
        else:
            os.environ.setdefault("TIKTOKEN_CACHE_DIR", str(cache))

    if port is None:
        port = pick_port()

    if print_port:
        # First line of stdout, flushed, so the Tauri host can parse it.
        sys.stdout.write(f"PORT={port}\n")
        sys.stdout.flush()

    if watch_stdin:
        threading.Thread(target=_watch_stdin_eof, daemon=True).start()

    url = f"http://{host}:{port}"
    if open_browser:
        # Open after a short delay so the server is accepting connections.
        threading.Timer(1.0, lambda: webbrowser.open(url)).start()
        print(f"ContextViz running at {url}")

    import uvicorn

    from .main import app  # imported here so TIKTOKEN_CACHE_DIR is already set

    uvicorn.run(app, host=host, port=port, log_level="info")


def main() -> None:
    parser = argparse.ArgumentParser(prog="contextviz", description="Visualize local Claude Code session context")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=None, help="Port to bind (default: a free port)")
    parser.add_argument("--no-browser", action="store_true", help="Do not open a browser window")
    parser.add_argument("--print-port", action="store_true", help="Print 'PORT=<n>' to stdout (used by the desktop app)")
    parser.add_argument("--watch-stdin", action="store_true", help="Exit when stdin closes (used by the desktop app)")
    args = parser.parse_args()

    run(
        host=args.host,
        port=args.port,
        open_browser=not args.no_browser,
        print_port=args.print_port,
        watch_stdin=args.watch_stdin,
    )


if __name__ == "__main__":
    main()

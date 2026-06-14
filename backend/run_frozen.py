"""PyInstaller entry point for the frozen ContextViz backend.

This is the analysis target for ``contextviz.spec``. It is a thin wrapper around
``app.server.main`` whose only extra job is the freeze ceremony:
``multiprocessing.freeze_support()`` must be the very first thing that runs, or a
one-file build on Windows re-launches itself in a loop.
"""

import multiprocessing

if __name__ == "__main__":
    multiprocessing.freeze_support()

    from app.server import main

    main()

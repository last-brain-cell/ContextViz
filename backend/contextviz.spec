# PyInstaller spec for the ContextViz backend (one-file).
#
# Build:  pyinstaller contextviz.spec   (run from backend/)
#
# Produces a single self-contained executable that serves the API + bundled SPA.
# It is reused two ways: by the curl/iwr install script, and as the Tauri
# sidecar. Build `frontend/dist` and warm `tiktoken_cache/` BEFORE running this.

from PyInstaller.utils.hooks import (
    collect_all,
    collect_submodules,
    copy_metadata,
)

# uvicorn loads its protocol/loop/lifespan implementations by string at runtime,
# so PyInstaller can't see them statically — collect every submodule.
hiddenimports = []
hiddenimports += collect_submodules("uvicorn")
hiddenimports += collect_submodules("app")
# The tiktoken encoding constructors live in a namespace package discovered at
# runtime. Without these the bundled BPE blob is useless ("Unknown encoding").
hiddenimports += [
    "tiktoken_ext",
    "tiktoken_ext.openai_public",
    "anyio._backends._asyncio",
    "uvloop",
    "httptools",
    "websockets",
    "regex",
]

datas = [
    ("tiktoken_cache", "tiktoken_cache"),
    ("../frontend/dist", "frontend/dist"),
]

# pydantic v2 has a compiled core with dynamic imports; several libs read their
# own distribution metadata.
for pkg in ("pydantic", "pydantic_core"):
    d, b, h = collect_all(pkg)
    datas += d
    hiddenimports += h

for pkg in ("tiktoken", "fastapi", "starlette", "pydantic"):
    datas += copy_metadata(pkg)


a = Analysis(
    ["run_frozen.py"],
    pathex=[],
    binaries=[],
    datas=datas,
    hiddenimports=hiddenimports,
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=[],
    noarchive=False,
)

pyz = PYZ(a.pure)

exe = EXE(
    pyz,
    a.scripts,
    a.binaries,
    a.datas,
    [],
    name="contextviz-backend",
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,
    runtime_tmpdir=None,
    console=True,
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
)

"""Streaming JSONL reader, tolerant of malformed lines."""

from __future__ import annotations

from pathlib import Path
from typing import Any, Iterator

import orjson


def iter_records(path: Path) -> Iterator[dict[str, Any]]:
    """Yield one parsed object per line; silently skip lines that don't parse."""
    with path.open("rb") as fh:
        for raw in fh:
            raw = raw.strip()
            if not raw:
                continue
            try:
                yield orjson.loads(raw)
            except orjson.JSONDecodeError:
                continue


def read_all(path: Path) -> list[dict[str, Any]]:
    return list(iter_records(path))

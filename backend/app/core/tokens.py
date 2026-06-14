"""Token estimation.

The transcript never gives a per-component token breakdown — only the exact
aggregate per turn. So we estimate each component's size from its text and then
reconcile the estimates to the exact total (see reconstruction.py).

We use a character-per-token heuristic calibrated per content kind. If `tiktoken`
is installed we use it as a closer (but still approximate — it is not Claude's
tokenizer) estimate; otherwise we fall back to the divisor heuristic. Every number
this module produces is therefore an ESTIMATE and must be labelled as such.
"""

from __future__ import annotations

import json
from typing import Any

# Characters-per-token by content kind (heuristic; calibrated to typical text).
DIVISORS = {
    "prose": 4.0,
    "code": 3.0,
    "json": 3.2,
    "default": 3.6,
}

# Fixed token cost for an inline image (approximate; varies with resolution).
IMAGE_TOKENS = 1_300

try:  # optional dependency
    import tiktoken

    _ENC = tiktoken.get_encoding("cl100k_base")
except Exception:  # pragma: no cover - tiktoken optional / offline
    _ENC = None


def estimate_text(text: str, kind: str = "default") -> int:
    if not text:
        return 0
    if _ENC is not None:
        try:
            return len(_ENC.encode(text))
        except Exception:
            pass
    divisor = DIVISORS.get(kind, DIVISORS["default"])
    return max(1, round(len(text) / divisor))


def stringify(content: Any) -> str:
    """Flatten arbitrary JSON content to text for length estimation."""
    if content is None:
        return ""
    if isinstance(content, str):
        return content
    if isinstance(content, (dict, list)):
        return json.dumps(content, ensure_ascii=False)
    return str(content)


def using_tiktoken() -> bool:
    return _ENC is not None

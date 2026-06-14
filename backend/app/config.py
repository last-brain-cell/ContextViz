"""Global configuration: locations, model pricing, and context-window sizes.

These constants back the economics + reconstruction engines in later phases. They
live here so there is a single source of truth.
"""

from __future__ import annotations

import os
from pathlib import Path


def claude_home() -> Path:
    """Resolve the Claude Code home dir. Overridable via CLAUDE_HOME for testing."""
    return Path(os.environ.get("CLAUDE_HOME", str(Path.home() / ".claude")))


def projects_dir() -> Path:
    return claude_home() / "projects"


# Per-million-token pricing (USD). input = base prompt price; output = completion.
# cache write multipliers: 1.25x (5m TTL), 2x (1h TTL); cache read: 0.1x of input.
MODEL_PRICING: dict[str, dict[str, float]] = {
    "claude-fable-5": {"input": 10.0, "output": 50.0},
    "claude-opus-4-8": {"input": 5.0, "output": 25.0},
    "claude-opus-4-7": {"input": 5.0, "output": 25.0},
    "claude-opus-4-6": {"input": 5.0, "output": 25.0},
    "claude-sonnet-4-6": {"input": 3.0, "output": 15.0},
    "claude-haiku-4-5": {"input": 1.0, "output": 5.0},
}

CACHE_WRITE_5M_MULT = 1.25
CACHE_WRITE_1H_MULT = 2.0
CACHE_READ_MULT = 0.1

DEFAULT_PRICING = {"input": 5.0, "output": 25.0}

# Context windows. The 1M window is an opt-in variant; the transcript only signals
# it via a "1m" marker in the model id (e.g. "claude-opus-4-8[1m]"). Standard
# Claude models are 200K, so we default there — that 200K budget is the number a
# user actually cares about for "how full is my window". `effective_context_window`
# bumps to the larger tier when a turn provably exceeded 200K.
STANDARD_CONTEXT_WINDOW = 200_000
LARGE_CONTEXT_WINDOW = 1_000_000
DEFAULT_CONTEXT_WINDOW = STANDARD_CONTEXT_WINDOW


def pricing_for(model: str | None) -> dict[str, float]:
    if not model:
        return DEFAULT_PRICING
    return MODEL_PRICING.get(model, DEFAULT_PRICING)


def context_window_for(model: str | None) -> int:
    if model and "1m" in model.lower():
        return LARGE_CONTEXT_WINDOW
    return DEFAULT_CONTEXT_WINDOW


def effective_context_window(model: str | None, total_tokens: int) -> int:
    """Window for the fuel gauge: never smaller than what a turn provably used."""
    window = context_window_for(model)
    if total_tokens > window:
        return LARGE_CONTEXT_WINDOW
    return window

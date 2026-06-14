"""Cache economics.

Reconstruct what a session actually cost and what it would have cost without
prompt caching — the difference is the headline "saved by caching" number.

Pricing model (per config.MODEL_PRICING, USD per 1M tokens):
  fresh input        1.00x  input price
  cache write (5m)   1.25x  input price
  cache write (1h)   2.00x  input price
  cache read         0.10x  input price
  output             1.00x  output price

Counterfactual (no caching): every turn resends its full prompt at 1.0x input —
i.e. (input + cache_creation + cache_read) charged as fresh input, plus output.
"""

from __future__ import annotations

from typing import Any

from .. import config
from .parser import ParsedSession, Turn


def _turn_cost(turn: Turn) -> dict[str, float]:
    price = config.pricing_for(turn.model)
    in_per = price["input"] / 1_000_000
    out_per = price["output"] / 1_000_000

    cc = turn.usage.get("cache_creation") or {}
    write_1h = int(cc.get("ephemeral_1h_input_tokens", 0) or 0)
    write_5m = int(cc.get("ephemeral_5m_input_tokens", 0) or 0)
    # If the split isn't recorded, treat all cache-creation as the cheaper 5m tier.
    if write_1h + write_5m == 0:
        write_5m = turn.cache_creation

    actual = (
        turn.input_tokens * in_per
        + write_5m * in_per * config.CACHE_WRITE_5M_MULT
        + write_1h * in_per * config.CACHE_WRITE_1H_MULT
        + turn.cache_read * in_per * config.CACHE_READ_MULT
        + turn.output_tokens * out_per
    )
    # No-cache counterfactual: whole prompt billed as fresh input.
    no_cache = turn.prompt_tokens * in_per + turn.output_tokens * out_per
    return {"actual": actual, "noCache": no_cache}


def compute_economics(session: ParsedSession) -> dict[str, Any]:
    fresh = cache_read = cache_creation = output = 0
    actual_cost = no_cache_cost = 0.0
    per_turn: list[dict[str, Any]] = []

    for i, t in enumerate(session.turns):
        fresh += t.input_tokens
        cache_read += t.cache_read
        cache_creation += t.cache_creation
        output += t.output_tokens
        costs = _turn_cost(t)
        actual_cost += costs["actual"]
        no_cache_cost += costs["noCache"]
        per_turn.append({
            "index": i,
            "costUsd": round(costs["actual"], 5),
            "cacheRead": t.cache_read,
            "cacheCreation": t.cache_creation,
            "freshInput": t.input_tokens,
            "output": t.output_tokens,
        })

    prompt_total = fresh + cache_read + cache_creation
    saved = no_cache_cost - actual_cost

    return {
        "sessionId": session.session_id,
        "models": session.models,
        "totalCostUsd": round(actual_cost, 4),
        "costWithoutCacheUsd": round(no_cache_cost, 4),
        "savedUsd": round(saved, 4),
        "savedPct": round(100 * saved / no_cache_cost, 1) if no_cache_cost else 0,
        "cacheHitRate": round(100 * cache_read / prompt_total, 1) if prompt_total else 0,
        "tokens": {
            "freshInput": fresh,
            "cacheRead": cache_read,
            "cacheCreation": cache_creation,
            "output": output,
        },
        "perTurn": per_turn,
    }

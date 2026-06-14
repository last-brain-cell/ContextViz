"""Redundancy Radar — context you paid to carry more than once.

Claude Code keeps every tool result resident in the context window until a compact.
Two patterns quietly waste that budget:

  1. Re-reads: the same file is Read again with no Edit/Write to it in between, so a
     second (near-identical) copy piles into the window. This is the dominant waste.
  2. Duplicate outputs: a non-Read tool returns byte-identical content more than once
     (e.g. the same command re-run with the same result).

For every avoidable copy we price the carrying cost — written to cache once, then
re-read at 0.1x on each turn it stayed resident:

    carrying_cost = tokens * input_price * (cache_write_mult + cache_read_mult * turns_resident)
"""

from __future__ import annotations

import hashlib
from typing import Any

from .. import config
from . import tokens
from .parser import ParsedSession
from .reconstruction import _added_turns, _tool_target, _tool_use_index

MOD_TOOLS = {"Edit", "Write", "MultiEdit", "NotebookEdit"}
READ_TOOLS = {"Read"}
MIN_DUP_TOKENS = 200      # ignore tiny identical outputs
MIN_GROUP_WASTED = 150    # don't list trivially small redundancy groups


def _results_index(session: ParsedSession) -> dict[str, dict[str, Any]]:
    """tool_use_id -> {tokens, turn, hash} for every tool_result."""
    added = _added_turns(session)
    total_turns = len(session.turns)
    out: dict[str, dict[str, Any]] = {}
    for r in session.records:
        if r.get("type") != "user":
            continue
        content = r.get("message", {}).get("content")
        if not isinstance(content, list):
            continue
        turn = added.get(r.get("uuid") or "", {}).get("turn", total_turns)
        for block in content:
            if not isinstance(block, dict) or block.get("type") != "tool_result":
                continue
            tid = block.get("tool_use_id")
            if not tid:
                continue
            text = tokens.stringify(block.get("content")).strip()
            out[tid] = {
                "tokens": tokens.estimate_text(text, "code") if text else 0,
                "turn": turn,
                "hash": hashlib.sha1(text.encode("utf-8", "ignore")).hexdigest(),
            }
    return out


def _ordered_tool_uses(session: ParsedSession) -> list[dict[str, Any]]:
    """Tool calls in transcript order with their target path."""
    events: list[dict[str, Any]] = []
    for r in session.records:
        if r.get("type") != "assistant":
            continue
        for block in r.get("message", {}).get("content", []) or []:
            if not isinstance(block, dict) or block.get("type") != "tool_use":
                continue
            inp = block.get("input") or {}
            path = inp.get("file_path") or inp.get("path")
            events.append({"name": block.get("name"), "path": path, "id": block.get("id")})
    return events


def _carry_cost(tok: int, turn: int, total_turns: int, in_price: float) -> float:
    resident = max(0, total_turns - turn)
    return tok * in_price * (config.CACHE_WRITE_5M_MULT + config.CACHE_READ_MULT * resident)


def analyze(session: ParsedSession) -> dict[str, Any]:
    total_turns = len(session.turns)
    model = session.models[0] if session.models else None
    in_price = config.pricing_for(model)["input"] / 1_000_000

    results = _results_index(session)
    tool_idx = _tool_use_index(session)
    events = _ordered_tool_uses(session)

    groups: list[dict[str, Any]] = []

    # 1. Edit-aware re-reads, grouped by file path.
    last_read: dict[str, bool] = {}
    reread: dict[str, dict[str, Any]] = {}
    for e in events:
        name, path, tid = e["name"], e["path"], e["id"]
        if name in MOD_TOOLS and path:
            last_read.pop(path, None)  # file changed → a later read is legitimate
        if name in READ_TOOLS and path:
            g = reread.setdefault(path, {"reads": 0, "redundant": []})
            g["reads"] += 1
            if last_read.get(path):
                res = results.get(tid, {})
                g["redundant"].append((res.get("tokens", 0), res.get("turn", total_turns)))
            last_read[path] = True

    for path, g in reread.items():
        if not g["redundant"]:
            continue
        wasted = sum(t for t, _ in g["redundant"])
        if wasted < MIN_GROUP_WASTED:
            continue
        cost = sum(_carry_cost(t, turn, total_turns, in_price) for t, turn in g["redundant"])
        groups.append({
            "kind": "reread",
            "tool": "Read",
            "target": path,
            "label": path.split("/")[-1],
            "totalCount": g["reads"],
            "redundantCount": len(g["redundant"]),
            "wastedTokens": wasted,
            "wastedCostUsd": round(cost, 4),
            "occurrenceTurns": sorted(turn for _, turn in g["redundant"]),
        })

    # 2. Byte-identical outputs from non-Read tools.
    by_hash: dict[str, list[dict[str, Any]]] = {}
    for tid, res in results.items():
        name = tool_idx.get(tid, {}).get("name")
        if name in READ_TOOLS or res["tokens"] < MIN_DUP_TOKENS:
            continue
        by_hash.setdefault(res["hash"], []).append({"tid": tid, **res})
    for occs in by_hash.values():
        if len(occs) < 2:
            continue
        occs.sort(key=lambda o: o["turn"])
        tok = occs[0]["tokens"]
        extras = occs[1:]
        wasted = tok * len(extras)
        if wasted < MIN_GROUP_WASTED:
            continue
        meta = tool_idx.get(occs[0]["tid"], {})
        target = _tool_target(meta.get("input"))
        cost = sum(_carry_cost(tok, o["turn"], total_turns, in_price) for o in extras)
        groups.append({
            "kind": "duplicate",
            "tool": meta.get("name") or "tool",
            "target": target,
            "label": (target.split("/")[-1] if target else (meta.get("name") or "output")),
            "totalCount": len(occs),
            "redundantCount": len(extras),
            "wastedTokens": wasted,
            "wastedCostUsd": round(cost, 4),
            "occurrenceTurns": [o["turn"] for o in occs],
        })

    groups.sort(key=lambda g: g["wastedTokens"], reverse=True)
    return {
        "sessionId": session.session_id,
        "model": model,
        "totals": {
            "groups": len(groups),
            "wastedTokens": sum(g["wastedTokens"] for g in groups),
            "wastedCostUsd": round(sum(g["wastedCostUsd"] for g in groups), 4),
            "redundantFetches": sum(g["redundantCount"] for g in groups),
        },
        "groups": groups[:30],
    }

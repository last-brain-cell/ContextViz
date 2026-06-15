"""File co-access graph for a session.

Extracts which files Claude accessed per turn and builds a graph where:
- Nodes  = files (sized by total access count, colored by read/write)
- Edges  = two files co-accessed in the same turn (weighted by frequency)

This reveals implicit coupling: if Claude always reads foo.py and bar.py together,
they are more tightly coupled than the codebase structure may suggest.
"""

from __future__ import annotations

import time
from collections import defaultdict
from pathlib import Path
from typing import Any

from . import paths
from .parser import ParsedSession, parse_session

# Simple module-level TTL cache — avoids re-parsing on repeat visits.
_cache: dict[str, tuple[float, dict[str, Any]]] = {}
_TTL = 120.0  # seconds


def _get(key: str) -> dict[str, Any] | None:
    entry = _cache.get(key)
    if entry and time.monotonic() - entry[0] < _TTL:
        return entry[1]
    return None


def _put(key: str, result: dict[str, Any]) -> dict[str, Any]:
    _cache[key] = (time.monotonic(), result)
    return result



# Tools whose `file_path` / `path` input targets a specific file.
READ_TOOLS = {"Read", "LSP"}
WRITE_TOOLS = {"Edit", "Write", "NotebookEdit"}
SEARCH_TOOLS = {"Grep", "Glob", "Bash", "ToolSearch", "WebFetch", "WebSearch"}

_FILE_KEY = ("file_path", "path")


def _file_target(tool: str, inp: Any) -> str | None:
    """Return the file path targeted by this tool call, or None."""
    if not isinstance(inp, dict):
        return None
    if tool in READ_TOOLS | WRITE_TOOLS:
        for k in _FILE_KEY:
            v = inp.get(k)
            if isinstance(v, str) and v.strip():
                return v.strip()
    return None


def _tool_class(tool: str) -> str:
    if tool in READ_TOOLS:
        return "read"
    if tool in WRITE_TOOLS:
        return "write"
    return "other"


def build_graph(session: ParsedSession) -> dict[str, Any]:
    """Return nodes + edges for the file co-access graph."""

    # Pass 1: collect every tool_use → {tool, file, class} keyed by tool_use_id.
    tool_info: dict[str, dict[str, Any]] = {}
    for r in session.records:
        if r.get("type") != "assistant":
            continue
        content = r.get("message", {}).get("content") or []
        for block in content:
            if not (isinstance(block, dict) and block.get("type") == "tool_use"):
                continue
            tid = block.get("id")
            if not tid:
                continue
            tool = block.get("name", "")
            inp = block.get("input", {})
            fp = _file_target(tool, inp)
            if fp:
                tool_info[tid] = {
                    "tool": tool,
                    "file": fp,
                    "cls": _tool_class(tool),
                }

    # Pass 2: group by requestId (a single LLM turn may emit many tool_use blocks).
    turn_files: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for r in session.records:
        if r.get("type") != "assistant":
            continue
        req_id = r.get("requestId") or r.get("uuid") or ""
        content = r.get("message", {}).get("content") or []
        for block in content:
            if not (isinstance(block, dict) and block.get("type") == "tool_use"):
                continue
            tid = block.get("id", "")
            info = tool_info.get(tid)
            if info:
                turn_files[req_id].append(info)

    # Pass 3: accumulate per-node access counts and per-edge co-access counts.
    node_reads: dict[str, int] = defaultdict(int)
    node_writes: dict[str, int] = defaultdict(int)
    edge_weight: dict[tuple[str, str], int] = defaultdict(int)

    for calls in turn_files.values():
        seen_in_turn: dict[str, str] = {}  # file → cls (last wins per turn)
        for c in calls:
            fp = c["file"]
            cls = c["cls"]
            if cls == "write":
                node_writes[fp] += 1
            else:
                node_reads[fp] += 1
            seen_in_turn[fp] = cls

        files = sorted(seen_in_turn.keys())
        for i in range(len(files)):
            for j in range(i + 1, len(files)):
                key = (files[i], files[j])
                edge_weight[key] += 1

    all_files = set(node_reads) | set(node_writes)

    nodes = [
        {
            "id": fp,
            "label": fp.split("/")[-1],
            "path": fp,
            "reads": node_reads[fp],
            "writes": node_writes[fp],
            "totalAccesses": node_reads[fp] + node_writes[fp],
        }
        for fp in sorted(all_files)
    ]

    edges = [
        {
            "source": src,
            "target": tgt,
            "weight": w,
        }
        for (src, tgt), w in sorted(edge_weight.items(), key=lambda x: -x[1])
    ]

    return {
        "nodeCount": len(nodes),
        "edgeCount": len(edges),
        "nodes": nodes,
        "edges": edges,
    }


def _merge(
    node_reads: dict[str, int],
    node_writes: dict[str, int],
    edge_weight: dict[tuple[str, str], int],
    result: dict[str, Any],
) -> None:
    """Merge a single build_graph result into running accumulators (in-place)."""
    for n in result["nodes"]:
        fp = n["id"]
        node_reads[fp] += n["reads"]
        node_writes[fp] += n["writes"]
    for e in result["edges"]:
        key = (e["source"], e["target"]) if e["source"] < e["target"] else (e["target"], e["source"])
        edge_weight[key] += e["weight"]


def _assemble(
    node_reads: dict[str, int],
    node_writes: dict[str, int],
    edge_weight: dict[tuple[str, str], int],
) -> dict[str, Any]:
    all_files = set(node_reads) | set(node_writes)
    nodes = [
        {
            "id": fp,
            "label": fp.split("/")[-1],
            "path": fp,
            "reads": node_reads[fp],
            "writes": node_writes[fp],
            "totalAccesses": node_reads[fp] + node_writes[fp],
        }
        for fp in sorted(all_files)
    ]
    edges = [
        {"source": src, "target": tgt, "weight": w}
        for (src, tgt), w in sorted(edge_weight.items(), key=lambda x: -x[1])
    ]
    return {"nodeCount": len(nodes), "edgeCount": len(edges), "nodes": nodes, "edges": edges}


def build_project_graph(project_dir: Path) -> dict[str, Any]:
    """Aggregate file co-access across recent sessions in one project."""
    key = f"project:{project_dir}"
    if (hit := _get(key)) is not None:
        return hit
    node_reads: dict[str, int] = defaultdict(int)
    node_writes: dict[str, int] = defaultdict(int)
    edge_weight: dict[tuple[str, str], int] = defaultdict(int)
    for jsonl in paths.session_jsonl_files(project_dir):
        try:
            session = parse_session(jsonl)
            _merge(node_reads, node_writes, edge_weight, build_graph(session))
        except Exception:
            continue
    return _put(key, _assemble(node_reads, node_writes, edge_weight))


def build_all_graph() -> dict[str, Any]:
    """Aggregate file co-access across every project on the machine."""
    key = "all"
    if (hit := _get(key)) is not None:
        return hit
    node_reads: dict[str, int] = defaultdict(int)
    node_writes: dict[str, int] = defaultdict(int)
    edge_weight: dict[tuple[str, str], int] = defaultdict(int)
    for project_dir in paths.list_project_dirs():
        for jsonl in paths.session_jsonl_files(project_dir):
            try:
                session = parse_session(jsonl)
                _merge(node_reads, node_writes, edge_weight, build_graph(session))
            except Exception:
                continue
    return _put(key, _assemble(node_reads, node_writes, edge_weight))

"""Parse a session transcript into an indexed, navigable structure.

The transcript is a flat list of JSON lines. A subset of them — `user`,
`assistant`, `attachment`, `system` — carry `uuid`/`parentUuid` and form a single
linked chain (the conversation, including injected attachments). The remaining
lines (`mode`, `permission-mode`, `last-prompt`, `ai-title`, `file-history-snapshot`,
…) are side metadata with no uuid and are kept separately.

Assistant responses may be split across several lines that share one `requestId`
and an identical `usage`; we group these into "turns". Each turn's prompt size —
`input + cache_creation + cache_read` — is the exact context-window size feeding it.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path
from typing import Any

from . import jsonl

# Line types that participate in the parentUuid chain.
CHAIN_TYPES = {"user", "assistant", "attachment", "system"}


@dataclass
class Turn:
    """One assistant response (possibly several lines sharing a requestId)."""

    request_id: str | None
    anchor_uuid: str          # uuid of the first line of the response
    parent_uuid: str | None   # what the prompt was built on (context = ancestors of this)
    timestamp: str | None
    model: str | None
    usage: dict[str, Any]
    line_indexes: list[int]

    @property
    def input_tokens(self) -> int:
        return int(self.usage.get("input_tokens", 0) or 0)

    @property
    def cache_read(self) -> int:
        return int(self.usage.get("cache_read_input_tokens", 0) or 0)

    @property
    def cache_creation(self) -> int:
        return int(self.usage.get("cache_creation_input_tokens", 0) or 0)

    @property
    def output_tokens(self) -> int:
        return int(self.usage.get("output_tokens", 0) or 0)

    @property
    def prompt_tokens(self) -> int:
        """Exact context-window size entering this turn (the load-bearing invariant)."""
        return self.input_tokens + self.cache_read + self.cache_creation


@dataclass
class ParsedSession:
    path: Path
    session_id: str
    records: list[dict[str, Any]]                       # every line, in file order
    by_uuid: dict[str, dict[str, Any]]                  # chain lines indexed by uuid
    turns: list[Turn]                                   # assistant responses, in order
    title: str | None
    models: list[str]

    def ancestors(self, uuid: str | None, *, include_self: bool = True) -> list[dict[str, Any]]:
        """Walk parentUuid from `uuid` to the root; returned oldest-first."""
        chain: list[dict[str, Any]] = []
        seen: set[str] = set()
        cur = uuid
        if not include_self and cur is not None:
            node = self.by_uuid.get(cur)
            cur = node.get("parentUuid") if node else None
        while cur and cur not in seen:
            seen.add(cur)
            node = self.by_uuid.get(cur)
            if node is None:
                break
            chain.append(node)
            cur = node.get("parentUuid")
        chain.reverse()
        return chain


def _extract_title(records: list[dict[str, Any]]) -> str | None:
    title = None
    for r in records:
        if r.get("type") == "ai-title" and r.get("aiTitle"):
            title = r["aiTitle"]  # last one wins (titles get refined)
    return title


def _build_turns(records: list[dict[str, Any]]) -> list[Turn]:
    turns: list[Turn] = []
    by_request: dict[str, Turn] = {}
    for i, r in enumerate(records):
        if r.get("type") != "assistant":
            continue
        msg = r.get("message") or {}
        usage = msg.get("usage")
        if not usage:
            continue
        rid = r.get("requestId")
        key = rid or r.get("uuid")
        existing = by_request.get(key) if rid else None
        if existing is not None:
            existing.line_indexes.append(i)
            continue
        turn = Turn(
            request_id=rid,
            anchor_uuid=r.get("uuid"),
            parent_uuid=r.get("parentUuid"),
            timestamp=r.get("timestamp"),
            model=msg.get("model"),
            usage=usage,
            line_indexes=[i],
        )
        turns.append(turn)
        if rid:
            by_request[rid] = turn
    return turns


def _parse(path: Path) -> ParsedSession:
    records = jsonl.read_all(path)
    by_uuid: dict[str, dict[str, Any]] = {}
    for r in records:
        uid = r.get("uuid")
        if uid and r.get("type") in CHAIN_TYPES:
            by_uuid[uid] = r
    turns = _build_turns(records)
    models: list[str] = []
    for t in turns:
        if t.model and t.model not in models:
            models.append(t.model)
    return ParsedSession(
        path=path,
        session_id=path.stem,
        records=records,
        by_uuid=by_uuid,
        turns=turns,
        title=_extract_title(records),
        models=models,
    )


@lru_cache(maxsize=16)
def _parse_cached(path_str: str, mtime_ns: int) -> ParsedSession:
    return _parse(Path(path_str))


def parse_session(path: Path) -> ParsedSession:
    """Parse with an in-memory cache keyed by path + mtime (cheap scrubber refetch)."""
    stat = path.stat()
    return _parse_cached(str(path), stat.st_mtime_ns)

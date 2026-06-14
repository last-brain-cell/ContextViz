"""Context Window X-ray reconstruction.

Given a session and a turn (assistant response), reconstruct what occupied the
context window feeding that turn, broken down by category.

Method:
  1. ANCHOR (exact): the turn's prompt size = input + cache_creation + cache_read.
     This is authoritative — the headline is never estimated.
  2. COMPOSE (estimated): walk the parentUuid path of everything that preceded the
     turn, categorize each piece, and estimate its tokens from text length.
  3. RECONCILE: the one component we cannot read from the transcript is the system
     prompt + tool schemas. We treat it as the remainder (exact total minus the sum
     of readable estimates), so the breakdown always sums exactly to the headline.
     If readable estimates overshoot the total, we scale them down instead.

Every number is tagged with a confidence tier: exact / derived / estimated.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

from .. import config
from . import tokens
from .parser import ParsedSession

# key -> (display label, fixed ordering hint)
CATEGORY_LABELS = {
    "system": "System prompt + tools",
    "mcp": "MCP instructions",
    "skills": "Skill listing",
    "memory": "CLAUDE.md / memory",
    "history": "Conversation history",
    "tools": "Tool results",
    "thinking": "Thinking",
    "images": "Images",
}


@dataclass
class _Item:
    id: str
    label: str
    tokens: float
    detail: str | None = None
    added_turn: int | None = None
    confidence: str = "estimated"


@dataclass
class _Cat:
    key: str
    tokens: float = 0.0
    items: list[_Item] = field(default_factory=list)

    def add(self, item: _Item) -> None:
        self.items.append(item)
        self.tokens += item.tokens


def _tool_use_index(session: ParsedSession) -> dict[str, dict[str, Any]]:
    """Map tool_use_id -> {name, input} across all assistant tool_use blocks."""
    out: dict[str, dict[str, Any]] = {}
    for r in session.records:
        if r.get("type") != "assistant":
            continue
        for block in r.get("message", {}).get("content", []) or []:
            if isinstance(block, dict) and block.get("type") == "tool_use":
                tid = block.get("id")
                if tid:
                    out[tid] = {"name": block.get("name"), "input": block.get("input")}
    return out


def _tool_target(tool_input: Any) -> str | None:
    """A short human hint for what a tool call acted on (path / command / pattern)."""
    if not isinstance(tool_input, dict):
        return None
    for key in ("file_path", "path", "command", "pattern", "url", "query", "description"):
        val = tool_input.get(key)
        if isinstance(val, str) and val.strip():
            return val.strip()[:80]
    return None


def _quick_chars(record: dict[str, Any]) -> int:
    """Cheap char-length of a record's payload, for cache-delta dominance checks."""
    rtype = record.get("type")
    if rtype == "attachment":
        att = record.get("attachment", {}) or {}
        if att.get("type") == "mcp_instructions_delta":
            return len("".join(att.get("addedBlocks") or []))
        return len(tokens.stringify(att.get("content")))
    if rtype in ("user", "assistant"):
        return len(tokens.stringify(record.get("message", {}).get("content")))
    return 0


def _added_turns(session: ParsedSession) -> dict[str, dict[str, Any]]:
    """For each message uuid: the turn it first entered context, and whether that
    turn's cache_creation can be confidently attributed to it (so we can label the
    item's tokens 'derived' from an exact measurement rather than pure estimate).

    Memoized on the (lru-cached) session object so the scrubber stays cheap.
    """
    cached = getattr(session, "_added_turns_cache", None)
    if cached is not None:
        return cached

    added: dict[str, dict[str, Any]] = {}
    seen: set[str] = set()
    for ti, turn in enumerate(session.turns):
        path = session.ancestors(turn.parent_uuid, include_self=True)
        new = [r for r in path if r.get("uuid") and r["uuid"] not in seen]
        for r in new:
            seen.add(r["uuid"])
        total_new = sum(_quick_chars(r) for r in new) or 1
        cc = turn.cache_creation
        for r in new:
            chars = _quick_chars(r)
            dominant = chars >= 0.55 * total_new
            # ~4 chars/token: does this message's size roughly equal the cache write?
            est_tokens = chars / 4
            matches = cc > 200 and 0.45 <= (est_tokens / cc if cc else 0) <= 2.0
            added[r["uuid"]] = {"turn": ti, "derived": bool(dominant and matches)}

    session._added_turns_cache = added  # type: ignore[attr-defined]
    return added


def _categorize(
    session: ParsedSession,
    messages: list[dict[str, Any]],
    tool_idx: dict[str, dict[str, Any]],
    added: dict[str, dict[str, Any]],
) -> dict[str, _Cat]:
    cats: dict[str, _Cat] = {k: _Cat(k) for k in CATEGORY_LABELS}

    for r in messages:
        rtype = r.get("type")
        uid = (r.get("uuid") or "")[:8]
        info = added.get(r.get("uuid") or "", {})
        aturn = info.get("turn")
        conf = "derived" if info.get("derived") else "estimated"

        def mk(cat: str, **kw: Any) -> None:
            cats[cat].add(_Item(added_turn=aturn, confidence=conf, **kw))

        if rtype == "attachment":
            att = r.get("attachment", {}) or {}
            atype = att.get("type")
            if atype == "mcp_instructions_delta":
                names = att.get("addedNames") or []
                blocks = att.get("addedBlocks") or []
                for i, block in enumerate(blocks):
                    name = names[i] if i < len(names) else f"server {i + 1}"
                    mk("mcp", id=f"mcp:{uid}:{i}", label=name,
                       tokens=tokens.estimate_text(tokens.stringify(block), "prose"),
                       detail="MCP server instructions")
            elif atype == "skill_listing":
                count = att.get("skillCount")
                mk("skills", id=f"skills:{uid}", label=f"Skill listing ({count} skills)",
                   tokens=tokens.estimate_text(att.get("content") or "", "prose"))
            elif atype == "nested_memory":
                content = att.get("content")
                text = content.get("content") if isinstance(content, dict) else content
                path = att.get("path") or (content.get("path") if isinstance(content, dict) else "")
                label = (path or "CLAUDE.md").split("/")[-1] or "CLAUDE.md"
                mk("memory", id=f"mem:{uid}", label=label,
                   tokens=tokens.estimate_text(tokens.stringify(text), "prose"), detail=path)
            elif atype == "hook_additional_context":
                mk("history", id=f"hook:{uid}", label="hook context",
                   tokens=tokens.estimate_text(tokens.stringify(att.get("content")), "default"))
            # deferred_tools_delta / hook_success / diagnostics: counted via system baseline
            continue

        if rtype == "user":
            content = r.get("message", {}).get("content")
            if isinstance(content, str):
                if content.strip():
                    mk("history", id=f"u:{uid}", label="User prompt",
                       tokens=tokens.estimate_text(content, "prose"),
                       detail=content.strip()[:120])
            elif isinstance(content, list):
                for j, block in enumerate(content):
                    if not isinstance(block, dict):
                        continue
                    btype = block.get("type")
                    if btype == "tool_result":
                        tid = block.get("tool_use_id")
                        meta = tool_idx.get(tid or "", {})
                        name = meta.get("name") or "tool"
                        target = _tool_target(meta.get("input"))
                        label = f"{name}" + (f" · {target.split('/')[-1]}" if target else "")
                        mk("tools", id=f"tr:{uid}:{j}", label=label,
                           tokens=tokens.estimate_text(tokens.stringify(block.get("content")), "code"),
                           detail=target)
                    elif btype == "text":
                        mk("history", id=f"ut:{uid}:{j}", label="User message",
                           tokens=tokens.estimate_text(block.get("text") or "", "prose"))
                    elif btype == "image":
                        mk("images", id=f"img:{uid}:{j}", label="Image",
                           tokens=float(tokens.IMAGE_TOKENS))
            continue

        if rtype == "assistant":
            for j, block in enumerate(r.get("message", {}).get("content", []) or []):
                if not isinstance(block, dict):
                    continue
                btype = block.get("type")
                if btype == "thinking":
                    text = block.get("thinking") or ""
                    if text:
                        mk("thinking", id=f"th:{uid}:{j}", label="Thinking",
                           tokens=tokens.estimate_text(text, "prose"))
                elif btype == "text":
                    mk("history", id=f"at:{uid}:{j}", label="Assistant reply",
                       tokens=tokens.estimate_text(block.get("text") or "", "prose"))
                elif btype == "tool_use":
                    mk("history", id=f"tu:{uid}:{j}", label=f"{block.get('name', 'tool')} call",
                       tokens=tokens.estimate_text(tokens.stringify(block.get("input")), "json"))
    return cats


def _reconcile(cats: dict[str, _Cat], total: int) -> tuple[dict[str, _Cat], str]:
    """Make categories sum exactly to `total`. Returns (cats, system_confidence)."""
    readable = sum(c.tokens for c in cats.values())
    system_conf = "derived"

    if readable <= 0:
        cats["system"].tokens = float(total)
        return cats, "estimated"

    if readable >= total:
        # Estimates overshoot the measured total — scale everything down to fit.
        scale = total / readable
        for c in cats.values():
            c.tokens *= scale
            for it in c.items:
                it.tokens *= scale
        cats["system"].tokens = 0.0
        system_conf = "estimated"
    else:
        cats["system"].tokens = float(total - readable)
    return cats, system_conf


def _serialize_items(items: list[_Item], total: int, cap: int = 24) -> list[dict[str, Any]]:
    items = sorted(items, key=lambda i: i.tokens, reverse=True)
    out: list[dict[str, Any]] = []
    for it in items[:cap]:
        tok = round(it.tokens)
        out.append({
            "id": it.id,
            "label": it.label,
            "tokens": tok,
            "pct": round(100 * tok / total, 2) if total else 0,
            "detail": it.detail,
            "addedAtTurn": it.added_turn,
            "confidence": it.confidence,
        })
    if len(items) > cap:
        rest = round(sum(i.tokens for i in items[cap:]))
        out.append({
            "id": "rollup",
            "label": f"+{len(items) - cap} more",
            "tokens": rest,
            "pct": round(100 * rest / total, 2) if total else 0,
            "detail": None,
            "addedAtTurn": None,
            "confidence": "estimated",
        })
    return out


def reconstruct(session: ParsedSession, leaf_uuid: str) -> dict[str, Any] | None:
    turn = next((t for t in session.turns if t.anchor_uuid == leaf_uuid), None)
    if turn is None:
        return None

    total = turn.prompt_tokens
    # Everything preceding the assistant's response, oldest-first.
    messages = session.ancestors(turn.parent_uuid, include_self=True)
    tool_idx = _tool_use_index(session)
    added = _added_turns(session)
    cats = _categorize(session, messages, tool_idx, added)
    cats, system_conf = _reconcile(cats, total)

    categories = []
    for key, cat in cats.items():
        tok = round(cat.tokens)
        if tok <= 0 and not cat.items and key != "system":
            continue
        conf = system_conf if key == "system" else "estimated"
        categories.append({
            "key": key,
            "label": CATEGORY_LABELS[key],
            "tokens": tok,
            "pct": round(100 * tok / total, 2) if total else 0,
            "confidence": conf,
            "items": _serialize_items(cat.items, total) if key != "system" else [],
        })
    categories.sort(key=lambda c: c["tokens"], reverse=True)

    return {
        "leaf": leaf_uuid,
        "model": turn.model,
        "contextWindow": config.effective_context_window(turn.model, total),
        "total": total,
        "exact": {
            "inputTokens": turn.input_tokens,
            "cacheRead": turn.cache_read,
            "cacheCreation": turn.cache_creation,
            "outputTokens": turn.output_tokens,
        },
        "usingTiktoken": tokens.using_tiktoken(),
        "categories": categories,
    }

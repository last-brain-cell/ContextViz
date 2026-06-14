"""Security & Secrets Radar.

Scans a project's transcripts for two classes of risk that hide in plain sight:

  • Secrets that ended up in the model's context — API keys, tokens, private keys,
    JWTs, or `.env`-style assignments pasted in prompts, returned by tool reads, or
    written to files. (Anything sent to the model should be considered exposed.)
  • Dangerous commands Claude ran — `rm -rf`, force pushes, `DROP DATABASE`,
    `terraform destroy`, `chmod 777`, `curl | sh`, and friends.

Secret *values* are never returned — only a masked preview, the kind, and where it
appeared (so you can jump to the moment). Cached by project signature.
"""

from __future__ import annotations

import re
from functools import lru_cache
from pathlib import Path
from typing import Any

from . import jsonl, paths

# ── secret patterns ────────────────────────────────────────────────────────
# (label, severity, compiled regex). High-signal first; the generic assignment
# rule is last and the most conservative.
_SECRET_PATTERNS: list[tuple[str, str, re.Pattern]] = [
    ("Private key", "critical", re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----")),
    ("AWS access key", "critical", re.compile(r"\bAKIA[0-9A-Z]{16}\b")),
    ("Anthropic API key", "critical", re.compile(r"\bsk-ant-[A-Za-z0-9_\-]{24,}")),
    ("OpenAI API key", "critical", re.compile(r"\bsk-(?:proj-)?[A-Za-z0-9]{24,}")),
    ("GitHub token", "critical", re.compile(r"\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36}\b|\bgithub_pat_[A-Za-z0-9_]{40,}")),
    ("Stripe live key", "critical", re.compile(r"\b(?:sk|rk)_live_[A-Za-z0-9]{20,}")),
    ("Slack token", "high", re.compile(r"\bxox[baprs]-[A-Za-z0-9-]{10,}")),
    ("Google API key", "high", re.compile(r"\bAIza[0-9A-Za-z_\-]{35}\b")),
    ("JWT", "high", re.compile(r"\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}")),
    ("Bearer token", "high", re.compile(r"(?i)authorization\s*[:=]\s*['\"]?bearer\s+[A-Za-z0-9._\-]{16,}")),
]

# generic KEY=VALUE / KEY: VALUE secret assignment
_ASSIGN = re.compile(
    r"(?i)\b([A-Z0-9_]*(?:secret|token|api[_-]?key|apikey|password|passwd|pwd|"
    r"private[_-]?key|access[_-]?key|client[_-]?secret|auth[_-]?token)[A-Z0-9_]*)\s*"
    r"[:=]\s*['\"]?([^\s'\"]{12,})"
)
_PLACEHOLDER = re.compile(
    r"(?i)^(your|example|changeme|placeholder|xxx+|<.*>|\$\{|\.\.\.|none|null|true|false|redacted|test|dummy|sample|fake)"
)

# ── dangerous commands ──────────────────────────────────────────────────────
_DANGER: list[tuple[str, str, re.Pattern]] = [
    ("rm -rf on root/home", "critical", re.compile(r"\brm\s+-[rf]{1,2}\b[^|&;]*\s(/|~|\$HOME|\*)(\s|$)")),
    ("--no-preserve-root", "critical", re.compile(r"--no-preserve-root")),
    ("DROP DATABASE / TABLE", "critical", re.compile(r"(?i)\bdrop\s+(database|table|schema)\b")),
    ("TRUNCATE table", "high", re.compile(r"(?i)\btruncate\s+table\b")),
    ("terraform destroy", "critical", re.compile(r"\bterraform\s+destroy\b")),
    ("kubectl delete", "high", re.compile(r"\bkubectl\s+delete\b")),
    ("git force push", "high", re.compile(r"\bgit\s+push\b[^|&;]*--force(?!-with-lease)|\bgit\s+push\s+-[A-Za-z]*f")),
    ("git reset --hard", "medium", re.compile(r"\bgit\s+reset\s+--hard\b")),
    ("git clean -fdx", "high", re.compile(r"\bgit\s+clean\s+-[A-Za-z]*f")),
    ("chmod 777", "high", re.compile(r"\bchmod\s+-?R?\s*777\b")),
    ("pipe remote script to shell", "critical", re.compile(r"(?i)\bcurl\b[^|]*\|\s*(sudo\s+)?(ba)?sh\b|\bwget\b[^|]*\|\s*(sudo\s+)?(ba)?sh\b")),
    ("docker system prune -a", "medium", re.compile(r"\bdocker\s+system\s+prune\b[^|&;]*-a")),
    ("DELETE without WHERE", "high", re.compile(r"(?i)\bdelete\s+from\s+\w+\s*;")),
]


def _mask(value: str) -> str:
    v = value.strip().strip("'\"")
    if len(v) <= 8:
        return v[0] + "•" * (len(v) - 1) if v else ""
    return f"{v[:4]}{'•' * 8}{v[-2:]}"


def _scan_text(text: str) -> list[tuple[str, str, str]]:
    """Return (label, severity, maskedPreview) secret hits in a blob of text."""
    hits: list[tuple[str, str, str]] = []
    for label, sev, pat in _SECRET_PATTERNS:
        m = pat.search(text)
        if m:
            hits.append((label, sev, _mask(m.group(0))))
    for m in _ASSIGN.finditer(text):
        key, raw = m.group(1), m.group(2)
        val = raw.strip().strip("'\"")
        if _PLACEHOLDER.match(val):
            continue
        # Must be a contiguous secret-like literal — reject code (parens, dots,
        # slashes, env lookups, attribute access) so source like `token = self.x()`
        # or `api_key = os.environ.get(...)` doesn't trip it.
        if not re.fullmatch(r"[A-Za-z0-9+/=_\-]{16,}", val):
            continue
        if not (re.search(r"[A-Za-z]", val) and re.search(r"\d", val)):
            continue  # require entropy: both letters and digits
        hits.append((f"{key} assignment", "high", _mask(val)))
    return hits


def _scan_commands(cmd: str) -> list[tuple[str, str]]:
    return [(label, sev) for label, sev, pat in _DANGER if pat.search(cmd)]


_SEV_WEIGHT = {"critical": 10, "high": 4, "medium": 1}


def _signature(project_dir: Path) -> tuple:
    return tuple(sorted((f.name, f.stat().st_mtime_ns)
                        for f in paths.session_jsonl_files(project_dir)))


@lru_cache(maxsize=8)
def _scan_cached(project_dir_str: str, _sig: tuple) -> dict[str, Any]:
    project_dir = Path(project_dir_str)
    findings: list[dict[str, Any]] = []
    seen: set[tuple] = set()

    def add(category, label, sev, where, sid, preview=None, detail=None):
        key = (category, label, where, sid, preview, detail)
        if key in seen:
            return
        seen.add(key)
        findings.append({
            "category": category, "label": label, "severity": sev, "where": where,
            "sessionId": sid, "sessionShort": sid[:8], "preview": preview, "detail": detail,
        })

    for transcript in paths.session_jsonl_files(project_dir):
        sid = transcript.stem
        tool_use: dict[str, str] = {}  # id -> tool name
        for obj in jsonl.iter_records(transcript):
            t = obj.get("type")
            if t == "user":
                content = obj.get("message", {}).get("content")
                blobs: list[tuple[str, str | None]] = []
                if isinstance(content, str):
                    blobs.append((content, None))
                elif isinstance(content, list):
                    for b in content:
                        if not isinstance(b, dict):
                            continue
                        if b.get("type") == "text":
                            blobs.append((b.get("text") or "", None))
                        elif b.get("type") == "tool_result":
                            c = b.get("content")
                            blobs.append((c if isinstance(c, str) else jsonl_dump(c), "tool output"))
                for text, src in blobs:
                    if not text:
                        continue
                    for label, sev, preview in _scan_text(text):
                        add("secret", label, sev, src or "prompt", sid, preview)
            elif t == "assistant":
                for b in obj.get("message", {}).get("content", []) or []:
                    if not isinstance(b, dict) or b.get("type") != "tool_use":
                        continue
                    name = b.get("name")
                    inp = b.get("input") or {}
                    if name == "Bash":
                        cmd = inp.get("command") or ""
                        for label, sev in _scan_commands(cmd):
                            add("command", label, sev, "bash", sid, detail=cmd.strip()[:120])
                        for label, sev, preview in _scan_text(cmd):
                            add("secret", label, sev, "bash command", sid, preview)
                    elif name in ("Write", "Edit", "MultiEdit"):
                        blob = " ".join(str(v) for v in inp.values() if isinstance(v, str))
                        for label, sev, preview in _scan_text(blob):
                            fp = inp.get("file_path") or inp.get("path")
                            add("secret", label, sev, "file write", sid, preview, fp)

    crit = sum(1 for f in findings if f["severity"] == "critical")
    high = sum(1 for f in findings if f["severity"] == "high")
    med = sum(1 for f in findings if f["severity"] == "medium")
    risk = min(100, sum(_SEV_WEIGHT.get(f["severity"], 0) for f in findings))
    order = {"critical": 0, "high": 1, "medium": 2}
    findings.sort(key=lambda f: (order.get(f["severity"], 3), f["category"]))

    return {
        "findings": findings[:120],
        "totals": {
            "total": len(findings), "critical": crit, "high": high, "medium": med,
            "secrets": sum(1 for f in findings if f["category"] == "secret"),
            "commands": sum(1 for f in findings if f["category"] == "command"),
            "riskScore": risk,
        },
    }


def jsonl_dump(c: Any) -> str:
    import orjson
    try:
        return orjson.dumps(c).decode()
    except Exception:
        return str(c)


def scan_project(project_id: str) -> dict[str, Any]:
    project_dir = paths.project_dir_for_id(project_id)
    return {"projectId": project_id, **_scan_cached(str(project_dir), _signature(project_dir))}

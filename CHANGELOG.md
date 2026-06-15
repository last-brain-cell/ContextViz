# Changelog

All notable changes to ContextViz are documented here. This project adheres to
[Semantic Versioning](https://semver.org/).

## [0.1.0] — 2026-06-15

Initial public release.

### Added
- **Context X-ray** — per-category breakdown of the Claude Code context window
  (system prompt, MCP, skills, CLAUDE.md, history, tool results, thinking, images),
  reconciled to the exact per-turn token total.
- **Cache economics** — cost, dollars saved by prompt caching, hit rate, and a
  per-turn waterfall.
- **Redundancy Radar** — finds content carried more than once, priced by carry cost.
- **File Time Machine** + **File Evolution** — every saved version of every file a
  session (or the whole project) touched, with diffs and guarded restore-to-disk.
- **Impact Ledger** — global spend / $-saved / PRs-shipped dashboard with budget and
  forecast.
- **PR Autopsy**, **Error Intelligence**, **Security Radar**, **Memoization Advisor**,
  and the **Subagent explorer**.
- **Live-tail** — SSE stream that refreshes the X-ray as the active transcript grows.
- Distribution: PyPI (`contextviz`), dependency-free install scripts, and Tauri
  desktop installers (`.dmg` / `.exe` / `.AppImage` / `.deb`).

[0.1.0]: https://github.com/last-brain-cell/ContextViz/releases/tag/v0.1.0

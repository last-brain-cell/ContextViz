# Security Policy

## Reporting a vulnerability

Please report security issues **privately** rather than opening a public issue. Use
GitHub's [private vulnerability reporting](https://github.com/last-brain-cell/ContextViz/security/advisories/new)
for this repository, or email the maintainer.

Include a description of the issue, steps to reproduce, and the affected version.
We'll acknowledge your report and keep you updated on the fix.

## Scope and threat model

ContextViz runs entirely on your machine. It reads your local `~/.claude` data and
serves it over a local HTTP server bound to `127.0.0.1`; it does not transmit your
data anywhere. Areas most relevant to security:

- **File restore** (File Time Machine): writes to disk are guarded — the target must
  be a path the session actually tracked, and the backup hash is re-derived
  server-side. Reports of paths that bypass this guard are in scope.
- **Local server exposure**: the server is intended for localhost only. Any default
  configuration that exposes it more broadly is in scope.
- **Secret handling**: the Security Radar masks detected secret values. A path that
  leaks unmasked secrets through the API or UI is in scope.

## Supported versions

ContextViz is pre-1.0; security fixes target the latest released version.

#!/bin/sh
# ContextViz installer for macOS and Linux.
#
#   curl -fsSL https://raw.githubusercontent.com/last-brain-cell/ContextViz/main/install/install.sh | sh
#
# Downloads the prebuilt, dependency-free binary for your platform from the
# latest GitHub release, verifies its checksum, and installs it to ~/.local/bin.
set -eu

REPO="${CONTEXTVIZ_REPO:-last-brain-cell/ContextViz}"
INSTALL_DIR="${CONTEXTVIZ_INSTALL_DIR:-$HOME/.local/bin}"

say() { printf '\033[36m%s\033[0m\n' "$*"; }
err() { printf '\033[31merror:\033[0m %s\n' "$*" >&2; exit 1; }

os="$(uname -s)"
arch="$(uname -m)"
case "$os" in
  Darwin)
    case "$arch" in
      arm64) triple="aarch64-apple-darwin" ;;
      x86_64) triple="x86_64-apple-darwin" ;;
      *) err "unsupported macOS architecture: $arch" ;;
    esac ;;
  Linux)
    case "$arch" in
      x86_64) triple="x86_64-unknown-linux-gnu" ;;
      aarch64|arm64) triple="aarch64-unknown-linux-gnu" ;;
      *) err "unsupported Linux architecture: $arch" ;;
    esac ;;
  *) err "unsupported OS: $os (use the PyPI install or desktop app instead)" ;;
esac

asset="contextviz-${triple}.tar.gz"
base="https://github.com/${REPO}/releases/latest/download"

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

say "Downloading ${asset}..."
curl -fsSL "${base}/${asset}" -o "$tmp/$asset" || err "download failed for ${base}/${asset}"
curl -fsSL "${base}/${asset}.sha256" -o "$tmp/$asset.sha256" || err "checksum download failed"

say "Verifying checksum..."
expected="$(awk '{print $1}' "$tmp/$asset.sha256")"
if command -v sha256sum >/dev/null 2>&1; then
  actual="$(sha256sum "$tmp/$asset" | awk '{print $1}')"
else
  actual="$(shasum -a 256 "$tmp/$asset" | awk '{print $1}')"
fi
[ "$expected" = "$actual" ] || err "checksum mismatch (expected $expected, got $actual)"

say "Installing to ${INSTALL_DIR}..."
mkdir -p "$INSTALL_DIR"
tar -xzf "$tmp/$asset" -C "$tmp"
mv "$tmp/contextviz-backend" "$INSTALL_DIR/contextviz"
chmod +x "$INSTALL_DIR/contextviz"

# Clear the macOS quarantine flag so Gatekeeper doesn't block the binary.
if [ "$os" = "Darwin" ]; then
  xattr -d com.apple.quarantine "$INSTALL_DIR/contextviz" 2>/dev/null || true
fi

say "Installed ContextViz to ${INSTALL_DIR}/contextviz"
case ":$PATH:" in
  *":$INSTALL_DIR:"*) ;;
  *) printf '\nAdd it to your PATH:\n  export PATH="%s:$PATH"\n' "$INSTALL_DIR" ;;
esac
printf '\nRun it with:\n  contextviz\n'

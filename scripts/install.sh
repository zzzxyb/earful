#!/usr/bin/env bash
# One-line installer for Earful (macOS / Linux).
#   curl -fsSL https://raw.githubusercontent.com/zzzxyb/earful/main/scripts/install.sh | bash
# Uses the zzzxyb/earful repository; override with EARFUL_REPO if you publish a fork.
set -euo pipefail

REPO="${EARFUL_REPO:-zzzxyb/earful}"
VERSION="${EARFUL_VERSION:-latest}"
INSTALL_DIR="${EARFUL_INSTALL_DIR:-}"

if [ -z "$INSTALL_DIR" ]; then
  if [ -w /usr/local/bin ]; then
    INSTALL_DIR="/usr/local/bin"
  else
    INSTALL_DIR="$HOME/.local/bin"
  fi
fi

os="$(uname -s | tr '[:upper:]' '[:lower:]')"
arch="$(uname -m)"
case "$os" in
  darwin) platform="darwin" ;;
  linux) platform="linux" ;;
  *) echo "Unsupported OS: $os. On Windows use scripts/install.ps1." >&2; exit 1 ;;
esac
case "$arch" in
  x86_64 | amd64) cpu="x64" ;;
  arm64 | aarch64) cpu="arm64" ;;
  *) echo "Unsupported architecture: $arch" >&2; exit 1 ;;
esac

asset="earful-${platform}-${cpu}"
if [ "$VERSION" = "latest" ]; then
  url="https://github.com/${REPO}/releases/latest/download/${asset}"
else
  url="https://github.com/${REPO}/releases/download/${VERSION}/${asset}"
fi

tmp="$(mktemp)"
trap 'rm -f "$tmp"' EXIT
echo "Downloading $url"
if ! curl -fsSL "$url" -o "$tmp"; then
  echo "Download failed. If this repository has no Releases yet, build from source instead:" >&2
  echo "  bun install && bun run build" >&2
  exit 1
fi

mkdir -p "$INSTALL_DIR"
install -m 755 "$tmp" "$INSTALL_DIR/earful"
echo "Installed to $INSTALL_DIR/earful"

case ":$PATH:" in
  *":$INSTALL_DIR:"*) ;;
  *) echo "Note: $INSTALL_DIR is not in your PATH. Add it with: export PATH=\"$INSTALL_DIR:\$PATH\"" ;;
esac

if [ "${EARFUL_NO_SETUP:-}" != "1" ] && [ -t 1 ]; then
  if [ "$platform" = "darwin" ] || [ -n "${DISPLAY:-}" ] || [ -n "${WAYLAND_DISPLAY:-}" ]; then
    echo
    echo "Opening the Earful setup page in your browser..."
    "$INSTALL_DIR/earful" setup || echo "Run '$INSTALL_DIR/earful setup' to open the setup page."
  else
    echo
    echo "Next step: run 'earful setup' to open the setup page."
  fi
fi

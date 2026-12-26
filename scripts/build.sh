#!/usr/bin/env bash
# Cross-compile Earful single-file binaries for every supported platform.
# Usage: bash scripts/build.sh [output-dir]   (default: dist)
set -euo pipefail

cd "$(dirname "$0")/.."
OUT="${1:-dist}"
mkdir -p "$OUT"

targets=(
  "bun-darwin-arm64:earful-darwin-arm64"
  "bun-darwin-x64:earful-darwin-x64"
  "bun-linux-x64:earful-linux-x64"
  "bun-linux-arm64:earful-linux-arm64"
  "bun-windows-x64:earful-windows-x64.exe"
)

for entry in "${targets[@]}"; do
  target="${entry%%:*}"
  name="${entry##*:}"
  echo "▸ building $target → $OUT/$name"
  bun build --compile --minify --target="$target" ./src/cli.ts --outfile "$OUT/$name"
done

echo "Done. Binaries are in $OUT/"
ls -lh "$OUT"

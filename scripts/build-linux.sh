#!/bin/sh
# Builds release/halnagad-linux.tar.gz from a fresh web build (run `npm run build` first).
set -eu
root="$(cd "$(dirname "$0")/.." && pwd)"
out="$root/release"
stage="$(mktemp -d)"
trap 'rm -rf "$stage"' EXIT
mkdir -p "$stage/halnagad-linux" "$out"
cp -r "$root/dist" "$stage/halnagad-linux/app"
cp "$root/linux/halnagad.py" "$root/linux/halnagad.sh" "$stage/halnagad-linux/"
chmod +x "$stage/halnagad-linux/halnagad.py" "$stage/halnagad-linux/halnagad.sh"
tar -C "$stage" -czf "$out/halnagad-linux.tar.gz" halnagad-linux
echo "Built release/halnagad-linux.tar.gz"

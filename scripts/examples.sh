#!/bin/sh
# Renders examples/yaml/*.yaml to examples/png/*.png with headless Chrome.
#
#   sh scripts/examples.sh
#   CHROME=/path/to/chrome sh scripts/examples.sh   # custom Chrome path

set -e
cd "$(dirname "$0")/.."
CHROME=${CHROME:-"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"}
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p examples/png

for yaml in examples/yaml/*.yaml; do
  name=$(basename "$yaml" .yaml)
  node scripts/render.mjs "$yaml" "$tmp/$name.svg" >/dev/null
  size=$(sed -n 's/^<svg[^>]* width="\([0-9.]*\)" height="\([0-9.]*\)".*/\1,\2/p' "$tmp/$name.svg")
  "$CHROME" --headless --disable-gpu --hide-scrollbars --force-device-scale-factor=2 \
    --default-background-color=00000000 --window-size="$size" \
    --screenshot="$PWD/examples/png/$name.png" "file://$tmp/$name.svg" >/dev/null 2>&1
  echo "examples/png/$name.png"
done

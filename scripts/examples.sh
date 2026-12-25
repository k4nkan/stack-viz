#!/bin/sh
# examples/yaml/*.yaml を描画して examples/png/*.png に書き出す（見た目の確認用）。
# PNG への変換に Chrome のヘッドレスモードを使う。
#
#   sh scripts/examples.sh
#   CHROME=/path/to/chrome sh scripts/examples.sh   # Chrome の場所が違うとき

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

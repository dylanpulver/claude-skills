#!/usr/bin/env bash
# Render an OG/social image (1200x630 @2x) from an HTML file via headless Chrome.
#   render-og.sh <input.html> <output.png>
# The HTML should set a 1200x630 root box. Chrome renders with real system fonts (Georgia/Charter fine),
# which is why this beats SVG->PNG converters that miss the fonts.
set -euo pipefail
IN="${1:?usage: render-og.sh <input.html> <output.png>}"
OUT="${2:?usage: render-og.sh <input.html> <output.png>}"

CHROME=""
for c in \
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  "/Applications/Chromium.app/Contents/MacOS/Chromium" \
  "$(command -v google-chrome 2>/dev/null || true)" \
  "$(command -v chromium 2>/dev/null || true)"; do
  [ -n "$c" ] && [ -x "$c" ] && CHROME="$c" && break
done
[ -z "$CHROME" ] && { echo "no Chrome/Chromium found"; exit 1; }

# absolute file:// url
case "$IN" in /*) URL="file://$IN";; *) URL="file://$PWD/$IN";; esac

"$CHROME" --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=2 \
  --window-size=1200,630 --screenshot="$OUT" "$URL" >/dev/null 2>&1
[ -f "$OUT" ] && echo "wrote $OUT ($(du -h "$OUT" | cut -f1), 2400x1260)" || { echo "render failed"; exit 1; }

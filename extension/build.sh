#!/bin/bash
# Package the browser extension for Chrome / Firefox / Edge
# Output: extension/ai-bookmarks-extension.zip

EXT_DIR="$(cd "$(dirname "$0")" && pwd)"
OUTPUT="$EXT_DIR/ai-bookmarks-extension.zip"

# clean old package
rm -f "$OUTPUT"

cd "$EXT_DIR"
zip -r "$OUTPUT" \
  manifest.json \
  background.html \
  background.js \
  popup.html \
  popup.js \
  index.html \
  icons/icon16.png \
  icons/icon48.png \
  icons/icon128.png \
  -x "*.DS_Store" \
  -x "*.zip" \
  -x "install.html" \
  -x "build.sh"

echo "Package created: $OUTPUT"
ls -lh "$OUTPUT"

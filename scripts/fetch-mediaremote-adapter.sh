#!/usr/bin/env bash
# macOS only. Builds ungive/mediaremote-adapter (BSD-3-Clause) into
# vendor/mediaremote-adapter, where the agent finds it in development.
# Needs Xcode command line tools and cmake (brew install cmake).
set -euo pipefail
cd "$(dirname "$0")/.."
OUT=vendor/mediaremote-adapter
REF="${MRA_REF:-master}"
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
git clone --depth 1 --branch "$REF" https://github.com/ungive/mediaremote-adapter.git "$TMP/src"
cmake -S "$TMP/src" -B "$TMP/build" -DCMAKE_BUILD_TYPE=Release
cmake --build "$TMP/build" --config Release
mkdir -p "$OUT"
rm -rf "$OUT/MediaRemoteAdapter.framework"
cp "$TMP/src/bin/mediaremote-adapter.pl" "$OUT/"
cp -R "$TMP/build/MediaRemoteAdapter.framework" "$OUT/"
cp "$TMP/src/LICENSE" "$OUT/LICENSE"
echo "mediaremote-adapter ready in $OUT"
/usr/bin/perl "$OUT/mediaremote-adapter.pl" "$PWD/$OUT/MediaRemoteAdapter.framework" get || true

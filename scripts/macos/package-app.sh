#!/usr/bin/env bash
# Packs the release agent and mediaremote-adapter into Bedside.app (menu bar
# app, no Dock icon), ad-hoc signed. Run after `cargo build --release` and
# scripts/fetch-mediaremote-adapter.sh. Output: dist/Bedside.app
set -euo pipefail
cd "$(dirname "$0")/../.."
VERSION=$(grep -m1 '^version' apps/agent/Cargo.toml | cut -d'"' -f2)
APP=dist/Bedside.app
rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
cp target/release/bedside-agent "$APP/Contents/MacOS/bedside-agent"
cp -R vendor/mediaremote-adapter "$APP/Contents/Resources/mediaremote-adapter"
# App icon from the generated 1024 px icon.
ICONSET=$(mktemp -d)/Bedside.iconset
mkdir -p "$ICONSET"
for s in 16 32 128 256 512; do
  sips -z $s $s apps/agent/assets/icon-1024.png --out "$ICONSET/icon_${s}x${s}.png" >/dev/null
  sips -z $((s*2)) $((s*2)) apps/agent/assets/icon-1024.png --out "$ICONSET/icon_${s}x${s}@2x.png" >/dev/null
done
iconutil -c icns "$ICONSET" -o "$APP/Contents/Resources/Bedside.icns"
cat > "$APP/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>Bedside</string>
  <key>CFBundleDisplayName</key><string>Bedside</string>
  <key>CFBundleIconFile</key><string>Bedside</string>
  <key>CFBundleIdentifier</key><string>com.debojitsaha.bedside.agent</string>
  <key>CFBundleExecutable</key><string>bedside-agent</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>$VERSION</string>
  <key>CFBundleVersion</key><string>$VERSION</string>
  <key>LSMinimumSystemVersion</key><string>13.0</string>
  <key>LSUIElement</key><true/>
  <key>NSLocalNetworkUsageDescription</key><string>Bedside lets your phone find and control this Mac on your Wi-Fi.</string>
  <key>NSBonjourServices</key><array><string>_bedside._tcp</string></array>
</dict>
</plist>
PLIST
codesign --force --deep --sign - "$APP"
echo "packed $APP"

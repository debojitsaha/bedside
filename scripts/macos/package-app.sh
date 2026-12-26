#!/usr/bin/env bash
# Packs the release agent and mediaremote-adapter into bedside.app (menu bar
# app, no Dock icon), ad-hoc signed. Run after `cargo build --release` and
# scripts/fetch-mediaremote-adapter.sh. Output: dist/bedside.app
set -euo pipefail
cd "$(dirname "$0")/../.."
VERSION=$(grep -m1 '^version' apps/agent/Cargo.toml | cut -d'"' -f2)
APP=dist/bedside.app
rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
cp target/release/bedside-agent "$APP/Contents/MacOS/bedside-agent"
cp -R vendor/mediaremote-adapter "$APP/Contents/Resources/mediaremote-adapter"
cat > "$APP/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>bedside</string>
  <key>CFBundleDisplayName</key><string>bedside</string>
  <key>CFBundleIdentifier</key><string>com.debojitsaha.bedside.agent</string>
  <key>CFBundleExecutable</key><string>bedside-agent</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>$VERSION</string>
  <key>CFBundleVersion</key><string>$VERSION</string>
  <key>LSMinimumSystemVersion</key><string>13.0</string>
  <key>LSUIElement</key><true/>
  <key>NSLocalNetworkUsageDescription</key><string>bedside lets your phone find and control this Mac on your Wi-Fi.</string>
  <key>NSBonjourServices</key><array><string>_bedside._tcp</string></array>
</dict>
</plist>
PLIST
codesign --force --deep --sign - "$APP"
echo "packed $APP"

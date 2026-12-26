#!/usr/bin/env bash
# macOS / Linux: registers the agent as the Native Messaging host for the
# bedside extension in Chrome, Edge and Brave. Usage:
#   scripts/install-native-host.sh /absolute/path/to/bedside-agent
set -euo pipefail
AGENT="${1:?path to the bedside-agent binary}"
case "$AGENT" in /*) ;; *) echo "give an absolute path" >&2; exit 1;; esac
EXT_ID="${BEDSIDE_EXTENSION_ID:-bealmpllgnaialbgagbpdhkheeanjifi}"
MANIFEST=$(cat <<JSON
{
  "name": "com.bedside.agent",
  "description": "bedside agent bridge",
  "path": "$AGENT",
  "type": "stdio",
  "allowed_origins": ["chrome-extension://$EXT_ID/"]
}
JSON
)
if [[ "$(uname)" == "Darwin" ]]; then
  BASE="$HOME/Library/Application Support"
  DIRS=("$BASE/Google/Chrome/NativeMessagingHosts" "$BASE/Microsoft Edge/NativeMessagingHosts" "$BASE/BraveSoftware/Brave-Browser/NativeMessagingHosts")
else
  DIRS=("$HOME/.config/google-chrome/NativeMessagingHosts" "$HOME/.config/microsoft-edge/NativeMessagingHosts" "$HOME/.config/BraveSoftware/Brave-Browser/NativeMessagingHosts")
fi
for d in "${DIRS[@]}"; do
  mkdir -p "$d"
  printf '%s\n' "$MANIFEST" > "$d/com.bedside.agent.json"
  echo "wrote $d/com.bedside.agent.json"
done

#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(git -C "$SCRIPT_DIR/../.." rev-parse --show-toplevel 2>/dev/null || pwd)"
ENV_FILE="$REPO_ROOT/.env.local"

if [[ ! -f "$ENV_FILE" ]]; then
  echo "[infra:proxy] $ENV_FILE not found; skipping ngrok tunnel."
  exit 0
fi

set -a
source "$ENV_FILE"
set +a

if [[ -z "${DEV_NGROK_DOMAIN:-}" ]]; then
  echo "[infra:proxy] DEV_NGROK_DOMAIN is missing in $ENV_FILE; skipping ngrok tunnel."
  exit 0
fi

if ! command -v ngrok >/dev/null 2>&1; then
  echo "[infra:proxy] ngrok CLI is not installed; skipping ngrok tunnel."
  exit 0
fi

LOCAL_PORT="${DEV_API_PORT:-3001}"
LOCAL_TARGET="http://localhost:${LOCAL_PORT}"
PUBLIC_URL="https://${DEV_NGROK_DOMAIN}"

echo "[infra:proxy] starting ngrok ${PUBLIC_URL} -> ${LOCAL_TARGET}"
ngrok http --domain="$DEV_NGROK_DOMAIN" "$LOCAL_PORT" &
NGROK_PID=$!

cleanup() {
  echo "[infra:proxy] stopping ngrok"
  kill "$NGROK_PID" 2>/dev/null || true
}

trap cleanup SIGINT SIGTERM EXIT

sleep 3
if ! ps -p "$NGROK_PID" >/dev/null 2>&1; then
  echo "[infra:proxy] ngrok exited early; check ngrok logs."
  exit 0
fi

echo "[infra:proxy] tunnel live at ${PUBLIC_URL} (-> ${LOCAL_TARGET})"
wait "$NGROK_PID"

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

API_PORT="${DEV_API_PORT:-3001}"
DOCS_PORT="${DEV_DOCS_PORT:-3002}"
WEB_PORT="${DEV_WEB_PORT:-3003}"

BASE_SUBDOMAIN="${DEV_NGROK_DOMAIN%%.*}"
BASE_ZONE="${DEV_NGROK_DOMAIN#*.}"

if [[ -n "${BASE_SUBDOMAIN}" && -n "${BASE_ZONE}" && "${BASE_ZONE}" != "${DEV_NGROK_DOMAIN}" ]]; then
  DEFAULT_API_DOMAIN="api-${BASE_SUBDOMAIN}.${BASE_ZONE}"
  DEFAULT_DOCS_DOMAIN="docs-${BASE_SUBDOMAIN}.${BASE_ZONE}"
  DEFAULT_WEB_DOMAIN="web-${BASE_SUBDOMAIN}.${BASE_ZONE}"
else
  DEFAULT_API_DOMAIN="api.${DEV_NGROK_DOMAIN}"
  DEFAULT_DOCS_DOMAIN="docs.${DEV_NGROK_DOMAIN}"
  DEFAULT_WEB_DOMAIN="web.${DEV_NGROK_DOMAIN}"
fi

API_DOMAIN="${DEV_API_NGROK_DOMAIN:-$DEFAULT_API_DOMAIN}"
DOCS_DOMAIN="${DEV_DOCS_NGROK_DOMAIN:-$DEFAULT_DOCS_DOMAIN}"
WEB_DOMAIN="${DEV_WEB_NGROK_DOMAIN:-$DEFAULT_WEB_DOMAIN}"

NGROK_CONFIG="$(mktemp /tmp/snip-ngrok.XXXXXX.yml)"
cat >"$NGROK_CONFIG" <<EOF
version: 3
tunnels:
  api:
    proto: http
    addr: ${API_PORT}
    domain: ${API_DOMAIN}
  docs:
    proto: http
    addr: ${DOCS_PORT}
    domain: ${DOCS_DOMAIN}
  web:
    proto: http
    addr: ${WEB_PORT}
    domain: ${WEB_DOMAIN}
EOF

DEFAULT_NGROK_CONFIG_MAC="$HOME/Library/Application Support/ngrok/ngrok.yml"
DEFAULT_NGROK_CONFIG_XDG="$HOME/.config/ngrok/ngrok.yml"
DEFAULT_NGROK_CONFIG_LEGACY="$HOME/.ngrok2/ngrok.yml"
NGROK_CONFIG_ARG="$NGROK_CONFIG"

if [[ -f "$DEFAULT_NGROK_CONFIG_MAC" ]]; then
  NGROK_CONFIG_ARG="$DEFAULT_NGROK_CONFIG_MAC,$NGROK_CONFIG"
elif [[ -f "$DEFAULT_NGROK_CONFIG_XDG" ]]; then
  NGROK_CONFIG_ARG="$DEFAULT_NGROK_CONFIG_XDG,$NGROK_CONFIG"
elif [[ -f "$DEFAULT_NGROK_CONFIG_LEGACY" ]]; then
  NGROK_CONFIG_ARG="$DEFAULT_NGROK_CONFIG_LEGACY,$NGROK_CONFIG"
fi

echo "[infra:proxy] starting ngrok tunnels"
echo "[infra:proxy] https://${API_DOMAIN} -> http://localhost:${API_PORT}"
echo "[infra:proxy] https://${DOCS_DOMAIN} -> http://localhost:${DOCS_PORT}"
echo "[infra:proxy] https://${WEB_DOMAIN} -> http://localhost:${WEB_PORT}"
ngrok start --all --config "$NGROK_CONFIG_ARG" &
NGROK_PID=$!

cleanup() {
  echo "[infra:proxy] stopping ngrok"
  kill "$NGROK_PID" 2>/dev/null || true
  rm -f "$NGROK_CONFIG"
}

trap cleanup SIGINT SIGTERM EXIT

sleep 3
if ! ps -p "$NGROK_PID" >/dev/null 2>&1; then
  echo "[infra:proxy] ngrok exited early; check ngrok logs (you may already have another ngrok agent session running)."
  exit 0
fi

echo "[infra:proxy] tunnels are live"
wait "$NGROK_PID"

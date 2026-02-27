#!/usr/bin/env bash
set -euo pipefail

if [ -z "${SNIP_BEARER_TOKEN:-}" ]; then
  echo "✗ SNIP_BEARER_TOKEN is not set."
  echo ""
  echo "  Add to ~/.openclaw/openclaw.json:"
  echo '    { "skills": { "entries": { "snip-openclaw-skill": { "enabled": true, "apiKey": "<your-token>" } } } }'
  echo ""
  echo "  Or run the device grant setup flow to connect interactively."
  exit 1
fi

BASE_URL="${SNIP_API_BASE_URL:-https://api.getsnip.app}"
OPERATIONS_URL="${BASE_URL}/v3/operations"

HTTP_STATUS="$(curl -s -o /dev/null -w '%{http_code}' --config - 2>/dev/null <<EOF || true
url = "${OPERATIONS_URL}"
header = "Authorization: Bearer ${SNIP_BEARER_TOKEN}"
EOF
)"

if [ -z "${HTTP_STATUS}" ]; then
  HTTP_STATUS="000"
fi

if [ "${HTTP_STATUS}" = "000" ]; then
  echo "✗ Network error while contacting ${OPERATIONS_URL}."
  echo ""
  echo "  Check SNIP_API_BASE_URL and connectivity, then retry."
  exit 1
fi

if [ "${HTTP_STATUS}" = "200" ]; then
  echo "✓ Token valid"
  exit 0
else
  echo "✗ Token returned HTTP ${HTTP_STATUS} - it may be expired or revoked."
  echo ""
  echo "  Update apiKey in ~/.openclaw/openclaw.json or run the device grant flow again."
  exit 1
fi

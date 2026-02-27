#!/usr/bin/env bash
set -euo pipefail

BASE_URL="${SNIP_API_BASE_URL:-https://api.getsnip.app}"
OPERATIONS_URL="${BASE_URL}/v3/operations"

require_bin() {
  local bin_name="$1"
  if ! command -v "${bin_name}" >/dev/null 2>&1; then
    echo "✗ Missing required binary: ${bin_name}"
    exit 1
  fi
}

persist_token_to_openclaw() {
  if ! command -v openclaw >/dev/null 2>&1; then
    echo "⚠ openclaw CLI not found. Persist token manually:"
    echo '  openclaw config set skills.entries.snip-openclaw-skill.apiKey "<token>"'
    echo "  openclaw config set skills.entries.snip-openclaw-skill.enabled true"
    return
  fi

  if openclaw config set skills.entries.snip-openclaw-skill.apiKey "${SNIP_BEARER_TOKEN}" >/dev/null 2>&1 \
    && openclaw config set skills.entries.snip-openclaw-skill.enabled true >/dev/null 2>&1; then
    echo "✓ Saved token to OpenClaw config."
  else
    echo "⚠ Could not write token with openclaw CLI. Persist manually:"
    echo '  openclaw config set skills.entries.snip-openclaw-skill.apiKey "<token>"'
    echo "  openclaw config set skills.entries.snip-openclaw-skill.enabled true"
  fi
}

run_device_grant() {
  require_bin curl
  require_bin jq

  echo "SNIP_BEARER_TOKEN is not set. Starting interactive device grant."

  DEVICE_RESPONSE="$(
    jq -n \
      --arg device_name "$(hostname)" \
      --arg agent_name "${OPENCLAW_AGENT_NAME:-OpenClaw Agent}" \
      '{
        platform: "OPENCLAW",
        client_name: "OpenClaw",
        device_name: $device_name,
        agent_name: $agent_name
      }' \
      | curl -s -X POST "${BASE_URL}/v3/agent-grant/authorize" \
        -H "Content-Type: application/json" \
        --data @- \
      || true
  )"

  DEVICE_CODE="$(printf '%s' "${DEVICE_RESPONSE}" | jq -r '.device_code // empty' 2>/dev/null || true)"
  USER_CODE="$(printf '%s' "${DEVICE_RESPONSE}" | jq -r '.user_code // empty' 2>/dev/null || true)"
  VERIFY_URL="$(printf '%s' "${DEVICE_RESPONSE}" | jq -r '.verification_url_complete // .redirect_url // empty' 2>/dev/null || true)"

  if [ -z "${DEVICE_CODE}" ] || [ -z "${VERIFY_URL}" ]; then
    echo "✗ Failed to start device grant. Check SNIP_API_BASE_URL and connectivity."
    return 1
  fi

  echo ""
  echo "To connect Snip, open this link on your phone:"
  echo "${VERIFY_URL}"
  if [ -n "${USER_CODE}" ]; then
    echo ""
    echo "Or enter this code in Snip: ${USER_CODE}"
  fi
  echo ""
  echo "This link expires in 15 minutes."

  local max_attempts="${SNIP_DEVICE_GRANT_MAX_ATTEMPTS:-180}"
  local attempt=0
  local token_response=""
  local error_code=""
  local access_token=""

  while [ "${attempt}" -lt "${max_attempts}" ]; do
    token_response="$(
      jq -n --arg device_code "${DEVICE_CODE}" '{device_code: $device_code}' \
        | curl -s -X POST "${BASE_URL}/v3/agent-grant/token" \
          -H "Content-Type: application/json" \
          --data @- \
        || true
    )"

    error_code="$(printf '%s' "${token_response}" | jq -r '.error // empty' 2>/dev/null || true)"
    access_token="$(printf '%s' "${token_response}" | jq -r '.access_token // empty' 2>/dev/null || true)"

    if [ -n "${access_token}" ]; then
      SNIP_BEARER_TOKEN="${access_token}"
      export SNIP_BEARER_TOKEN
      echo "✓ Device authorization complete."
      persist_token_to_openclaw
      return 0
    fi

    case "${error_code}" in
      authorization_pending)
        sleep 5
        ;;
      slow_down)
        sleep 10
        ;;
      expired_token)
        echo "✗ Device grant expired before approval."
        return 1
        ;;
      access_denied)
        echo "✗ Device grant was denied."
        return 1
        ;;
      *)
        if [ -n "${error_code}" ]; then
          echo "✗ Device grant failed: ${error_code}"
          return 1
        fi
        sleep 5
        ;;
    esac
    attempt=$((attempt + 1))
  done

  echo "✗ Timed out waiting for device authorization."
  return 1
}

token_http_status() {
  local http_status
  http_status="$(curl -s -o /dev/null -w '%{http_code}' --config - 2>/dev/null <<EOF || true
url = "${OPERATIONS_URL}"
header = "Authorization: Bearer ${SNIP_BEARER_TOKEN}"
EOF
)"
  if [ -z "${http_status}" ]; then
    http_status="000"
  fi
  printf '%s' "${http_status}"
}

if [ -z "${SNIP_BEARER_TOKEN:-}" ]; then
  run_device_grant || exit 1
fi

HTTP_STATUS="$(token_http_status)"

if [ "${HTTP_STATUS}" = "000" ]; then
  echo "✗ Network error while contacting ${OPERATIONS_URL}."
  echo ""
  echo "  Check SNIP_API_BASE_URL and connectivity, then retry."
  exit 1
fi

if [ "${HTTP_STATUS}" = "200" ]; then
  echo "✓ Token valid"
  exit 0
fi

if [ "${HTTP_STATUS}" = "401" ] || [ "${HTTP_STATUS}" = "403" ]; then
  echo "✗ Token returned HTTP ${HTTP_STATUS} - refreshing via device grant."
  unset SNIP_BEARER_TOKEN
  run_device_grant || exit 1

  HTTP_STATUS="$(token_http_status)"
  if [ "${HTTP_STATUS}" = "200" ]; then
    echo "✓ Token valid"
    exit 0
  fi

  echo "✗ Refreshed token returned HTTP ${HTTP_STATUS}."
  exit 1
else
  echo "✗ Token returned HTTP ${HTTP_STATUS} - it may be expired or revoked."
  echo ""
  echo "  Re-run this script and complete device grant when prompted."
  exit 1
fi

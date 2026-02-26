#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SKILL_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"

TOKEN_FILE="${OPENCLAW_SNIP_TOKEN_FILE:-${SKILL_DIR}/.local/snip-bearer-token.txt}"
BASE_URL="${SNIP_API_BASE_URL:-https://api.getsnip.app}"

print_missing_or_invalid_token_instructions() {
  cat <<EOF
No valid saved Snip bearer token was found.
Paste the token into this local file and rerun the check:
  ${TOKEN_FILE}

Do not send bearer tokens through chat.
EOF
}

if [[ ! -f "${TOKEN_FILE}" ]]; then
  print_missing_or_invalid_token_instructions
  exit 2
fi

SAVED_TOKEN="$(tr -d '\r' < "${TOKEN_FILE}" | head -n 1 | tr -d '[:space:]')"

if [[ -z "${SAVED_TOKEN}" ]]; then
  print_missing_or_invalid_token_instructions
  exit 2
fi

if [[ "${SAVED_TOKEN}" != snip_* ]]; then
  echo "Saved token format is invalid (expected prefix: snip_)."
  print_missing_or_invalid_token_instructions
  exit 2
fi

OPERATIONS_URL="${BASE_URL}/v3/operations"
RESPONSE_BODY_FILE="$(mktemp)"
trap 'rm -f "${RESPONSE_BODY_FILE}"' EXIT

HTTP_CODE="$(
  curl \
    --silent \
    --show-error \
    --output "${RESPONSE_BODY_FILE}" \
    --write-out "%{http_code}" \
    --header "Authorization: Bearer ${SAVED_TOKEN}" \
    "${OPERATIONS_URL}" || true
)"

if [[ "${HTTP_CODE}" == "200" ]]; then
  echo "Saved Snip bearer token is valid at ${BASE_URL}."
  exit 0
fi

if [[ "${HTTP_CODE}" == "401" || "${HTTP_CODE}" == "403" ]]; then
  echo "Saved Snip bearer token is rejected by ${OPERATIONS_URL} (HTTP ${HTTP_CODE})."
  print_missing_or_invalid_token_instructions
  exit 3
fi

echo "Token check returned HTTP ${HTTP_CODE} from ${OPERATIONS_URL}."
echo "Fix base URL/token and rerun this check before continuing."
exit 4

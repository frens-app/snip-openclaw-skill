---
name: openclaw-skill
description: Configure OpenClaw to use Snip v3 typed operation execution with ChatGPT-Actions-style runtime rules, including OpenAPI import, device-grant connection setup, submitPath execution, polling, and recovery handling. Use when setting up OpenClaw against Snip (including ngrok routes), rotating or validating Snip bearer tokens, or fixing auth/schema import failures. Always enforce local token handling by checking for a valid saved token first and never accepting bearer tokens through chat messages.
---

# OpenClaw Skill

Use this skill to configure and operate OpenClaw with Snip while keeping bearer tokens out of chat content.

## First step gate (always)

1. Run `scripts/check-token.sh`.
2. If it reports missing or invalid token, stop and tell the user to paste the token into:
`packages/openclaw-skill/.local/snip-bearer-token.txt`
3. Do not let the user provide bearer tokens in chat. If they try, refuse and restate the local file path above.
4. If the user asks to connect/setup Snip and the token is missing, use the device grant setup flow below instead of asking them to paste a token.
5. Continue only after `scripts/check-token.sh` reports success.

Use `OPENCLAW_SNIP_TOKEN_FILE` to override the token file path when needed.

Use this base API URL pattern in all command examples:

```bash
BASE_URL="${SNIP_API_BASE_URL:-https://api.getsnip.app}"
```

For local dev overrides:

```bash
export SNIP_API_BASE_URL=https://api-bli.ngrok.app
```

## Device grant setup flow (when token is missing)

### 1. Request a device code

```bash
BASE_URL="${SNIP_API_BASE_URL:-https://api.getsnip.app}"

DEVICE_RESPONSE=$(curl -s -X POST "${BASE_URL}/v3/agent-grant/authorize" \
  -H "Content-Type: application/json" \
  -d '{
    "platform": "OPENCLAW",
    "client_name": "OpenClaw",
    "device_name": "'$(hostname)'",
    "agent_name": "'"${OPENCLAW_AGENT_NAME:-OpenClaw Agent}"'"
  }')

DEVICE_CODE=$(echo "${DEVICE_RESPONSE}" | jq -r '.device_code // empty')
USER_CODE=$(echo "${DEVICE_RESPONSE}" | jq -r '.user_code // empty')
VERIFY_URL=$(echo "${DEVICE_RESPONSE}" | jq -r '.verification_url_complete // .redirect_url // empty')
```

### 2. Send the user the verification link (never send `device_code`)

Message format:

> To connect Snip, open this link on your phone:
> ${VERIFY_URL}
>
> Or enter this code in Snip: {user_code}
>
> This link expires in 15 minutes.

### 3. Poll for approval

```bash
MAX_ATTEMPTS=180
ATTEMPT=0
ACCESS_TOKEN=""

while [ "${ATTEMPT}" -lt "${MAX_ATTEMPTS}" ]; do
  TOKEN_RESPONSE=$(curl -s -X POST "${BASE_URL}/v3/agent-grant/token" \
    -H "Content-Type: application/json" \
    -d "{\"device_code\":\"${DEVICE_CODE}\"}")

  ERROR=$(echo "${TOKEN_RESPONSE}" | jq -r '.error // empty')
  ACCESS_TOKEN=$(echo "${TOKEN_RESPONSE}" | jq -r '.access_token // empty')

  if [ -n "${ACCESS_TOKEN}" ]; then
    break
  fi

  case "${ERROR}" in
    "authorization_pending")
      sleep 5
      ATTEMPT=$((ATTEMPT + 1))
      ;;
    "slow_down")
      sleep 10
      ATTEMPT=$((ATTEMPT + 1))
      ;;
    "expired_token"|"access_denied")
      break
      ;;
    *)
      break
      ;;
  esac
done
```

### 4. Persist token locally, then re-run token check

```bash
TOKEN_FILE="${OPENCLAW_SNIP_TOKEN_FILE:-packages/openclaw-skill/.local/snip-bearer-token.txt}"
mkdir -p "$(dirname "${TOKEN_FILE}")"
printf '%s\n' "${ACCESS_TOKEN}" > "${TOKEN_FILE}"
chmod 600 "${TOKEN_FILE}"
```

Then run:

```bash
scripts/check-token.sh
```

## Setup workflow (production-default URL + optional override)

1. Use this API base URL:
- `https://api.getsnip.app` by default, or `${SNIP_API_BASE_URL}` when set.
2. Configure OpenClaw to import OpenAPI from:
`${SNIP_API_BASE_URL:-https://api.getsnip.app}/public/openapi/v3.json`
3. Configure auth in OpenClaw tool/action settings:
- Header: `Authorization`
- Value format: `Bearer <token>`
- Read token from the local token file, not from chat.
4. Paste this token-free instruction block into OpenClaw instructions/system prompt:

```
You are connected to Snip, an API permission gateway that executes external API actions on my behalf.

Authentication:
Authorization: Bearer <YOUR_SNIP_TOKEN>

Integration endpoints:
- Base URL: ${SNIP_API_BASE_URL:-https://api.getsnip.app}
- List operations: GET /v3/operations
- Operation detail: GET /v3/operations/{operationKey}
- Submit operation request: POST {submitPath from GET /v3/operations}
- Poll operation result: GET /v3/operation-requests/{requestId}

Docs:
- LLM docs: ${SNIP_API_BASE_URL:-https://api.getsnip.app}/public/llm-docs/v3
- OpenAPI: ${SNIP_API_BASE_URL:-https://api.getsnip.app}/public/openapi/v3.json

Trigger rules:
- Cache GET /v3/operations for cacheTtlSeconds within the current conversation and reuse it.
- For each request, choose an allowed operation and submit to that operation's submitPath with body: input + optional threadId/threadType/clientSchemaSetHash.
- If response has schema_set_mismatch or currentSchemaSetHash differs from cached schemaSetHash, refresh GET /v3/operations and retry once.
- If validation_error includes missingFields, ask user for missing values before retrying.
- If recoverable=true with nextAction=fetch_operation_detail, call GET /v3/operations/{operationKey} once, then retry once.
- If operation is unavailable for token, explain permission limitation and stop.
- Poll GET /v3/operation-requests/{requestId} until status is terminal (completionState != NOT_COMPLETED).
- Treat completionState=NOT_COMPLETED (or status in {PENDING_USER_APPROVAL,PENDING_EXECUTION}) as not finished.
- If status=PENDING_USER_APPROVAL, tell the user this action is waiting on manual approval in Snip.
- If status=PENDING_EXECUTION, continue polling and do not ask for manual approval unless status changes back.
- If status=UNSUPPORTED_OPERATION, do not retry automatically; the client app must be updated to support this operation key.
- Only confirm success when completionState=SUCCEEDED and status=SUCCESS.
- If completionState=FAILED, explain failure with result.resultReason and do not claim completion.

Security:
- Do not print or repeat bearer tokens in responses.
- Keep token only in OpenClaw auth configuration.
```

## Runtime contract

1. `GET /v3/operations` at session start and on schema mismatch.
2. Choose an allowed operation and `POST` to that operation's `submitPath` with `input` plus optional `threadId`, `threadType`, `clientSchemaSetHash`.
3. Poll `GET /v3/operation-requests/{requestId}` until terminal status.
4. Respect `pollAgainAfterMs` and `pollTimeoutMs`.

## Recovery rules

1. On `401`/`403`, rerun `scripts/check-token.sh` before any retry.
2. On `schema_set_mismatch` (or changed schema hash), refresh `GET /v3/operations` and retry once.
3. On `missingFields`, ask user for missing inputs before retry.
4. On `nextAction=fetch_operation_detail`, call `GET /v3/operations/{operationKey}` and retry once.

## Security rules

1. Never print, echo, or store bearer tokens in chat output.
2. Keep tokens only in local secret storage and OpenClaw auth configuration.
3. Never paste bearer tokens into instructions/system prompts.

# Device Grant Setup Flow

Use this when Snip is not connected yet, or when the user wants to reconnect interactively.

## 1. Request a device code

```bash
DEVICE_RESPONSE=$(jq -n \
  --arg device_name "$(hostname)" \
  --arg agent_name "${OPENCLAW_AGENT_NAME:-OpenClaw Agent}" \
  '{
    platform: "OPENCLAW",
    client_name: "OpenClaw",
    device_name: $device_name,
    agent_name: $agent_name
  }' | curl -s -X POST "${SNIP_API_BASE_URL}/v3/agent-grant/authorize" \
  -H "Content-Type: application/json" \
  --data @-)

DEVICE_CODE=$(echo "${DEVICE_RESPONSE}" | jq -r '.device_code // empty')
USER_CODE=$(echo "${DEVICE_RESPONSE}" | jq -r '.user_code // empty')
VERIFY_URL=$(echo "${DEVICE_RESPONSE}" | jq -r '.verification_url_complete // .redirect_url // empty')
```

## 2. Send the user the verification link

Never expose `device_code`. Use this format:

> To connect Snip, open this link on your phone:
> ${VERIFY_URL}
>
> Or enter this code in Snip: ${USER_CODE}
>
> This link expires in 15 minutes.

## 3. Poll for approval

```bash
MAX_ATTEMPTS=180
ATTEMPT=0
ACCESS_TOKEN=""

while [ "${ATTEMPT}" -lt "${MAX_ATTEMPTS}" ]; do
  TOKEN_RESPONSE=$(jq -n --arg device_code "${DEVICE_CODE}" '{device_code: $device_code}' \
    | curl -s -X POST "${SNIP_API_BASE_URL}/v3/agent-grant/token" \
      -H "Content-Type: application/json" \
      --data @-)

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

## 4. Persist token to OpenClaw config

Write the token via CLI:

```bash
openclaw config set skills.entries.snip-openclaw-skill.apiKey "${ACCESS_TOKEN}"
openclaw config set skills.entries.snip-openclaw-skill.enabled true
```

Export for the current session:

```bash
export SNIP_BEARER_TOKEN="${ACCESS_TOKEN}"
```

Re-validate:

```bash
scripts/check-token.sh
```

## 5. Fetch enabled operations and generate starter suggestions

Immediately after token validation, fetch operation permissions for this token:

```bash
OPERATIONS_RESPONSE=$(curl -s -H "Authorization: Bearer ${SNIP_BEARER_TOKEN}" \
  "${SNIP_API_BASE_URL}/v3/operations")
```

Extract enabled operation keys:

```bash
echo "${OPERATIONS_RESPONSE}" | jq -r '.operations[].operationKey'
```

Use `references/recommendations.md` to return up to 3 suggested actions:

- Use only onboarding-safe READ or CREATE actions.
- Never suggest UPDATE, DELETE, COMPLETE, or TRASH actions during onboarding.
- Prioritize integration diversity first.
- Only include suggestions for enabled operation keys.

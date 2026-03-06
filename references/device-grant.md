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

While approval is pending, tell the user exactly:

> Please approve it in the Snip app, I'll check to see when it's approved.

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

## 5. Confirm login in user-friendly language

After successful token persistence and validation:

1. Reply with exactly: "You're logged in!"
2. Offer 2-3 recommended next actions in plain language (for example: look up upcoming events, add an event, check reminders).
3. Avoid technical status details unless the user explicitly asks for them.

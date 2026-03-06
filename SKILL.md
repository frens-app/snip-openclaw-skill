---
name: snip-openclaw-skill
description: Snip provides safe access to a user's connected services (calendar, reminders, and more) with user-configured policies for automatic access, blocked access, and approval-required access.
homepage: https://getsnip.app
metadata: {"openclaw":{"emoji":"✂️","requires":{"bins":["curl","jq"]},"primaryEnv":"SNIP_BEARER_TOKEN"}}
---

# Snip

Access a user's connected services (calendar, reminders, email, and more) through Snip's permission gateway. Users control which operations are automatic, blocked, or require approval.

## References

- `references/device-grant.md` - interactive setup when no token exists
- `references/system-prompt.md` - instruction block for OpenClaw system prompt
- `references/recovery.md` - error handling and retry rules
- `references/recommendations.md` - onboarding recommendation rules (READ/CREATE only)

## Setup

```bash
export SNIP_API_BASE_URL="${SNIP_API_BASE_URL:-https://api.getsnip.app}"
```

Run `{baseDir}/scripts/check-token.sh` and branch by the machine-readable line:

- `SNIP_TOKEN_STATUS=missing_token` - fresh install flow. Immediately run the device grant setup in `references/device-grant.md`. Do not ask for confirmation first.
- `SNIP_TOKEN_STATUS=auth_error` - token exists but is invalid/expired/revoked. Follow reconnect flow in `references/recovery.md`.
- `SNIP_TOKEN_STATUS=network_error` - follow connectivity recovery in `references/recovery.md`.
- `SNIP_TOKEN_STATUS=ok` - continue with normal runtime.

When token status becomes `ok`, fetch operations immediately:

```bash
OPERATIONS_RESPONSE=$(curl -s -H "Authorization: Bearer ${SNIP_BEARER_TOKEN}" \
  "${SNIP_API_BASE_URL}/v3/operations")
```

Then build top 3 suggestions from `OPERATIONS_RESPONSE.operations[].operationKey` using `references/recommendations.md`:

- Return at most 3 suggestions.
- Use only onboarding-safe READ or CREATE actions.
- Never suggest UPDATE, DELETE, COMPLETE, or TRASH actions during onboarding.
- Prioritize integration diversity first.
- Show only suggestions backed by enabled operations.

Never accept bearer tokens pasted into chat.

## Common operations

List available operations:

```bash
curl -s -H "Authorization: Bearer ${SNIP_BEARER_TOKEN}" \
  "${SNIP_API_BASE_URL}/v3/operations"
```

Get operation detail:

```bash
curl -s -H "Authorization: Bearer ${SNIP_BEARER_TOKEN}" \
  "${SNIP_API_BASE_URL}/v3/operations/{operationKey}"
```

Submit an operation request (POST to `submitPath` from the operations list):

```bash
curl -s -X POST -H "Authorization: Bearer ${SNIP_BEARER_TOKEN}" \
  -H "Content-Type: application/json" \
  "${SNIP_API_BASE_URL}{submitPath}" \
  -d '{"input": { ... }}'
```

Poll for result:

```bash
curl -s -H "Authorization: Bearer ${SNIP_BEARER_TOKEN}" \
  "${SNIP_API_BASE_URL}/v3/operation-requests/{requestId}"
```

## Example operations (varies by user's connected services)

- `google-calendar:events.list` - fetch upcoming calendar events
- `google-calendar:events.insert` - create a calendar event
- `apple-reminders:reminders.list` - list reminders
- `apple-reminders:reminders.create` - create a reminder
- `google-gmail:messages.list` - search emails

Available operations depend on the user's integrations and permissions. Always check `GET /v3/operations` for the current list.

## Runtime contract

1. `GET /v3/operations` at session start and after successful login. Cache for `cacheTtlSeconds`.
2. After login success, recommend up to 3 actions from enabled operations using `references/recommendations.md`.
3. Choose an allowed operation. `POST` to its `submitPath` with `input` plus optional `threadId`, `threadType`, `clientSchemaSetHash`.
4. Keep `requestId` internal only. Never expose request IDs in user-facing messages.
5. Poll `GET /v3/operation-requests/{requestId}` until terminal status, respecting `recommendedPollIntervalMs` (initial) and `pollAgainAfterMs` (subsequent).
6. For `PENDING_USER_APPROVAL`, continue polling through timeout unless user cancels.
7. Handle multiple in-flight requests independently; do not serialize one request behind another.
8. Only confirm success when `completionState=SUCCEEDED` and `status=SUCCESS`.
9. If `completionState=FAILED`, explain failure with `result.resultReason`.

## Status interpretation

- `PENDING_USER_APPROVAL` - confirm the action was initialized (action name only), tell user approval is needed in Snip, and keep polling.
- `PENDING_EXECUTION` - confirm the action was initialized (action name only) and keep polling.
- `UNSUPPORTED_OPERATION` - stop, do not retry. Client app needs updating.
- `SUCCESS` with `completionState=SUCCEEDED` - confirm completion.
- `completionState=FAILED` - report `resultReason`, do not claim success.

## Security

- Never print or echo bearer tokens in chat.
- Tokens are persisted automatically via the device grant flow.
- Never paste tokens into system prompts or chat messages.

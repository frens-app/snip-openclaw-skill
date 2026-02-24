# ChatGPT Actions Setup (V3 Typed Operation Execution)

This guide connects a Snip token to a custom GPT using Actions without placing the token in prompt text.

## Prerequisites

- Snip API is reachable on a public URL (for local dev, use your ngrok domain).
- You created a token in Snip with the permissions this GPT should have.

## 1) Create or select a token in Snip

- In Snip iOS, create a token for this GPT.
- Copy the token via **Copy token**.
- Copy the token-free instructions via **Copy setup message**.

Recommended model: one token per GPT to isolate blast radius.

## 2) Configure ChatGPT Actions

1. Open your custom GPT builder.
2. Add an Action and import schema from:
   - `https://<your-public-api>/public/openapi/v3.json`
3. Configure authentication:
   - Use bearer/API key style in `Authorization`.
   - Header value format: `Bearer <token>`.
   - Paste the Snip token in the Action auth field.
4. Paste Snip setup message into GPT Instructions.

Do not paste token values into GPT Instructions.

## 3) Runtime flow used by the GPT

1. `GET /v3/operations` at session start (and on schema mismatch).
2. Select an allowed operation and `POST` to its `submitPath` with:
   - typed semantic `input`
   - optional `clientSchemaSetHash`, `threadId`, `threadType`
3. `GET /v3/operation-requests/{requestId}` until terminal status.
   - Respect `pollAgainAfterMs` between polls.
   - Stop polling after `pollTimeoutMs`.

The model does not send raw path/query/body placement directly; Snip performs transport mapping internally.

## 4) Recovery behavior

- If response includes `schema_set_mismatch`, refresh `GET /v3/operations` and retry once.
- If response includes `missingFields`, ask user for the missing inputs before retry.
- If response includes `nextAction=fetch_operation_detail`, call `GET /v3/operations/{operationKey}` and retry once.

## 5) Validate integration

Run these checks from GPT chat:

1. One allowed read operation.
2. One allowed write operation.
3. One disallowed operation.
4. One request with missing required input fields.

Expected behavior:

- Missing auth token returns `401`.
- Disallowed operations return capability errors.
- Missing input fields return structured `missingFields`.
- Requests succeed once input is valid and operation permission exists.

## 6) Permission updates without re-pasting

- Paste setup message once.
- Update permissions in Snip Token Settings.
- Same token continues to work in ChatGPT Actions.
- Re-paste instructions only when instruction strategy changes, not for normal permission edits.

## 7) If import/call errors happen

See [ChatGPT Actions Troubleshooting](chatgpt-actions-troubleshooting.md) for:

- schema import incompatibilities
- `UnrecognizedKwargsError: input` / stale Action signatures
- server origin mismatch errors
- schema hash mismatch recovery

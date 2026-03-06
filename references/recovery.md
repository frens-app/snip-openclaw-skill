# Recovery Rules

Use user-friendly language in all recovery messages. Do not expose internal status/validation details unless the user explicitly asks for technical detail.

## 401 / 403 — Authentication failure

The session may be disconnected, expired, or revoked. Ask the user, "Do you want to log in to Snip now?" If yes, walk the user through the device grant flow to reconnect. Rerun `scripts/check-token.sh` before retrying. If reconnect succeeds, reply with exactly: "You're logged in!" and suggest 2-3 next actions.

## schema_set_mismatch

The cached schema hash no longer matches the server's `currentSchemaSetHash`. Refresh `GET /v3/operations` and retry the operation once.

## validation_error with missingFields

The submitted input is missing required fields. Ask the user for the missing values listed in `missingFields` before retrying.

## nextAction = fetch_operation_detail

The server is requesting a schema refresh for a specific operation. Call `GET /v3/operations/{operationKey}` once, then retry the operation once.

## UNSUPPORTED_OPERATION

The client app does not support this operation key. Do not retry automatically. Tell the user the operation is not available and the client app needs updating.

## Network errors (HTTP 000)

Could not reach the Snip API. Check `SNIP_API_BASE_URL` and network connectivity before retrying.

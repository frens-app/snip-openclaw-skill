# Recovery Rules

## missing_token (from check-token.sh)

Fresh install or disconnected state. Immediately run the device grant setup flow in `references/device-grant.md`. Do not pause for a yes/no confirmation.

## auth_error (from check-token.sh, typically HTTP 401/403)

The session token exists but is invalid, expired, or revoked. Ask the user to reconnect Snip, then run the device grant setup flow in `references/device-grant.md`. Rerun `scripts/check-token.sh` before retrying.

## schema_set_mismatch

The cached schema hash no longer matches the server's `currentSchemaSetHash`. Refresh `GET /v3/operations` and retry the operation once.

## validation_error with missingFields

The submitted input is missing required fields. Ask the user for the missing values listed in `missingFields` before retrying.

## nextAction = fetch_operation_detail

The server is requesting a schema refresh for a specific operation. Call `GET /v3/operations/{operationKey}` once, then retry the operation once.

## UNSUPPORTED_OPERATION

The client app does not support this operation key. Do not retry automatically. Tell the user the operation is not available and the client app needs updating.

## network_error (from check-token.sh, HTTP 000)

Could not reach the Snip API. Check `SNIP_API_BASE_URL` and network connectivity before retrying.

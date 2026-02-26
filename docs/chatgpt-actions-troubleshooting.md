# ChatGPT Actions Troubleshooting (V3)

Use this when Snip Actions import succeeds but calls fail, or when import itself reports schema errors.

## 1) `request body schema is not an object schema`

Cause:

- ChatGPT Actions importer only accepts object request bodies for operations.

Fix:

1. Ensure you are importing `GET /public/openapi/v3.json`.
2. Restart API after contract changes.
3. Re-import schema using a cache-busting query string, for example:
   - `https://<your-domain>/public/openapi/v3.json?rev=3`

## 2) `UnrecognizedKwargsError: input` (or stale submit shape)

Cause:

- The Action runtime is using a stale function signature from an older schema import.
- This error happens in the Actions layer before Snip request validation.

Fix:

1. Restart API so latest OpenAPI is served.
2. Delete the existing Action from the GPT.
3. Re-add and import from:
   - `https://<your-domain>/public/openapi/v3.json?rev=<new-number>`
4. Save the GPT.
5. Retry and confirm debug request params include:
   - `input`
   - optional `clientSchemaSetHash`, `threadId`, `threadType`

## 3) `None of the provided servers is under the root origin`

Cause:

- OpenAPI `servers.url` does not match the exact imported domain/protocol.

Fix:

1. Import from the same host used by the Action, for example `https://api-bli.ngrok.app` (dev) or `https://api.getsnip.app` (prod).
2. Ensure HTTPS is used end-to-end.
3. Re-import after server/base URL changes.

## 4) `validation_error` with missing fields

Cause:

- Request reached Snip but required operation input fields were missing or invalid.

Fix:

1. Call `GET /v3/operations/{operationKey}` for current input schema details.
2. Resubmit to the operation-specific `submitPath` with all required fields in `input`.

## 5) `schema_set_mismatch`

Cause:

- GPT cached an older operations contract.

Fix:

1. Refresh `GET /v3/operations`.
2. Retry once with updated `clientSchemaSetHash`.

# Snip Agent Integration (V3)

Snip v3 exposes semantic operation execution for agents:

- Discover allowed operations for the current token.
- Submit typed input to the operation-specific `submitPath`.
- Poll for terminal result.

Provider transport details (path/query/body mapping) are internal to Snip.

## Base URL

- Production: `https://api.gateway.app`
- Local dev example: `http://localhost:3001`

## Authentication

Use bearer auth with an opaque Snip token:

```bash
Authorization: Bearer snip_xxxxxxxxxxxxxxxxx
```

## 1) List allowed operations

`GET /v3/operations`

```bash
curl -X GET "https://api.gateway.app/v3/operations" \
  -H "Authorization: Bearer snip_your_agent_token"
```

Response includes:

- `operations[]` (token-scoped capabilities)
- `schemaSetHash` (contract set fingerprint)
- `cacheTtlSeconds` (refresh cadence guidance)
- `operations[].submitPath` (operation-specific submit endpoint)

## 2) Optional per-operation detail

`GET /v3/operations/{operationKey}`

```bash
curl -X GET "https://api.gateway.app/v3/operations/google-calendar:events.insert" \
  -H "Authorization: Bearer snip_your_agent_token"
```

Use this when you need exact input/response schema during recovery.

## 3) Submit operation request

`POST {submitPath from GET /v3/operations}`

### Request body

```json
{
  "input": {
    "calendarId": "primary",
    "summary": "Lunch with Leon",
    "start": {
      "dateTime": "2026-02-21T12:00:00-08:00",
      "timeZone": "America/Los_Angeles"
    },
    "end": {
      "dateTime": "2026-02-21T13:00:00-08:00",
      "timeZone": "America/Los_Angeles"
    }
  },
  "clientSchemaSetHash": "optional-last-known-hash"
}
```

### Example curl

```bash
curl -X POST "https://api.gateway.app/v3/operation-requests/google-calendar/events.insert" \
  -H "Authorization: Bearer snip_your_agent_token" \
  -H "Content-Type: application/json" \
  -d '{
    "input": {
      "calendarId": "primary",
      "summary": "Lunch with Leon",
      "start": {"dateTime":"2026-02-21T12:00:00-08:00","timeZone":"America/Los_Angeles"},
      "end": {"dateTime":"2026-02-21T13:00:00-08:00","timeZone":"America/Los_Angeles"}
    }
  }'
```

### Submit response

```json
{
  "requestId": "ab12cd34-...",
  "status": "PENDING",
  "pollTimeoutMs": 90000,
  "recommendedPollIntervalMs": 2000
}
```

## 4) Poll operation result

`GET /v3/operation-requests/{requestId}`

```bash
curl -X GET "https://api.gateway.app/v3/operation-requests/ab12cd34-..." \
  -H "Authorization: Bearer snip_your_agent_token"
```

## Recovery contract

Validation/capability errors are machine-readable and include:

- `code`
- `errorClass`
- `recoverable`
- `nextAction`
- `missingFields[]` (when applicable)
- `currentSchemaSetHash` (when applicable)

Recommended recovery policy:

1. If schema hash mismatches, refresh `GET /v3/operations` and retry once.
2. If `missingFields` exists, ask user for missing inputs.
3. If `nextAction=fetch_operation_detail`, fetch `GET /v3/operations/{operationKey}` and retry once.
4. Cap automated retries at one retry per request.

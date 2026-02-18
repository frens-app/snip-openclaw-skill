# Snip Agent Integration

Snip is an API permission gateway for AI agents. Agents submit requests to `/v1/proxy-requests` with an opaque token (`snip_...`) and poll the request ID for completion.

## Base URL

- Production: `https://api.gateway.app`
- Local dev example: `http://localhost:3001`

## Authentication

Pass the agent token in the `Authorization` header:

```bash
Authorization: Bearer snip_xxxxxxxxxxxxxxxxx
```

## 1) Discover permissions first

`GET /v1/proxy-requests/permissions`

```bash
curl -X GET "https://api.gateway.app/v1/proxy-requests/permissions" \
  -H "Authorization: Bearer snip_your_agent_token"
```

### Response

```json
{
  "agentLabel": "Claude - work assistant",
  "platform": "claude",
  "tokenExpiresAt": null,
  "permissions": [
    {
      "apiName": "Google Gmail",
      "apiSlug": "google-gmail",
      "endpointSlug": "messages.list",
      "endpointDescription": "List Gmail messages for a user",
      "method": "GET",
      "approvalMode": "AUTO",
      "permissionExpiresAt": null
    }
  ]
}
```

## 2) Submit proxied request

`POST /v1/proxy-requests`

### Request body

```json
{
  "endpoint": "/gmail/v1/users/me/messages",
  "method": "GET",
  "query": {
    "maxResults": "5"
  },
  "threadId": "conversation-123",
  "threadType": "conversation"
}
```

### Example curl

```bash
curl -X POST "https://api.gateway.app/v1/proxy-requests" \
  -H "Authorization: Bearer snip_your_agent_token" \
  -H "Content-Type: application/json" \
  -d '{
    "endpoint": "/gmail/v1/users/me/messages",
    "method": "GET",
    "query": { "maxResults": "5" },
    "threadId": "conv_01",
    "threadType": "conversation"
  }'
```

### Submit response

```json
{
  "requestId": "ab12cd34-...",
  "status": "PENDING",
  "pollTimeoutSeconds": 90,
  "recommendedPollIntervalSeconds": 2
}
```

## 3) Poll request result

`GET /v1/proxy-requests/{requestId}`

```bash
curl -X GET "https://api.gateway.app/v1/proxy-requests/ab12cd34-..." \
  -H "Authorization: Bearer snip_your_agent_token"
```

### Pending response

```json
{
  "status": "PENDING",
  "pollAgainAfterSeconds": 2
}
```

### Terminal response

```json
{
  "status": "SUCCESS",
  "pollAgainAfterSeconds": 0,
  "result": {
    "requestUrl": "https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=5",
    "responseBody": {
      "messages": []
    },
    "resultReason": "Request completed successfully",
    "userContext": "I like to proofread emails before sending"
  }
}
```

## Polling algorithm (recommended)

1. Submit with `POST /v1/proxy-requests`.
2. Poll `GET /v1/proxy-requests/{requestId}` until `status != PENDING`.
3. Sleep `pollAgainAfterSeconds` between polls.
4. Stop polling after `pollTimeoutSeconds` from submit.
5. Treat returned terminal status as final result.

## Result/status codes

- `PENDING`: Request accepted and not yet complete.
- `SUCCESS`: Upstream API call succeeded.
- `USER_DECLINED`: User denied the approval request.
- `NO_PERMISSION`: Agent token has no matching endpoint permission.
- `BLOCKED`: Permission exists but mode is `BLOCK`.
- `RATE_LIMITED`: Token exceeded `maxRequestsPerHour`.
- `EXPIRED`: Token or endpoint permission expired/revoked.
- `UPSTREAM_ERROR`: Upstream call failed or credentials became unusable.
- `TIMEOUT`: Request did not complete within the timeout window.

## Supported initial endpoint registry

### Google Gmail
- `GET /gmail/v1/users/{userId}/messages` (`messages.list`)
- `GET /gmail/v1/users/{userId}/messages/{messageId}` (`messages.get`)
- `POST /gmail/v1/users/{userId}/messages/send` (`messages.send`)
- `POST /gmail/v1/users/{userId}/messages/{messageId}/trash` (`messages.trash`)

### Google Calendar
- `GET /calendar/v3/calendars/{calendarId}/events` (`events.list`)
- `GET /calendar/v3/calendars/{calendarId}/events/{eventId}` (`events.get`)
- `POST /calendar/v3/calendars/{calendarId}/events` (`events.insert`)
- `PUT /calendar/v3/calendars/{calendarId}/events/{eventId}` (`events.update`)
- `DELETE /calendar/v3/calendars/{calendarId}/events/{eventId}` (`events.delete`)

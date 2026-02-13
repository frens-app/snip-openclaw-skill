# Snip Agent Integration

Snip is an API permission gateway for AI agents. Agents call Snip's `/proxy` endpoint using an opaque token (`snip_...`) instead of calling upstream APIs directly.

## Base URL

- Production: `https://api.gateway.app`
- Local dev example: `http://localhost:3001`

## Authentication

Pass the agent token in the `Authorization` header:

```bash
Authorization: Bearer snip_xxxxxxxxxxxxxxxxx
```

## 1) Discover permissions first

`GET /proxy/permissions`

```bash
curl -X GET "https://api.gateway.app/proxy/permissions" \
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

## 2) Execute proxied requests

`POST /proxy`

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
curl -X POST "https://api.gateway.app/proxy" \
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

### Response body

```json
{
  "requestUrl": "https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=5",
  "requestBody": null,
  "responseBody": {
    "messages": []
  },
  "result": "SUCCESS",
  "resultReason": "Request completed successfully",
  "userContext": "I like to proofread emails before sending"
}
```

## Timeout and approval behavior

When a permission is configured as `NOTIFY`, Snip sends push notifications to the user and waits for approval.

- Proxy request can stay open for up to **90 seconds**.
- If approved: request is forwarded upstream.
- If denied: `result = "USER_DECLINED"`.
- If no response in time: `result = "TIMEOUT"` with reason indicating 90-second timeout.

Agents should handle this as a normal long-polling response pattern.

## Result codes

- `SUCCESS`: Upstream API call succeeded.
- `USER_DECLINED`: User denied the approval request.
- `NO_PERMISSION`: Agent token has no matching endpoint permission.
- `BLOCKED`: Permission exists but mode is `BLOCK`.
- `EXPIRED`: Token or endpoint permission expired/revoked.
- `UPSTREAM_ERROR`: Upstream call failed or token decryption failed.
- `TIMEOUT`: User did not approve within 90 seconds or upstream timed out.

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

### Spotify
- `GET /v1/me/player/currently-playing` (`player.currently-playing`)
- `GET /v1/me/playlists` (`playlists.list`)
- `GET /v1/playlists/{playlistId}` (`playlists.get`)
- `PUT /v1/me/player/play` (`player.play`)
- `PUT /v1/me/player/pause` (`player.pause`)

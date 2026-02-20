# ChatGPT Actions Setup (Token in Auth, Not Instructions)

This guide connects a Snip token to a custom GPT using Actions while keeping the token out of prompt text.

## Prerequisites

- Snip API is reachable on a public URL (for local dev, use your ngrok domain).
- You have created a token in Snip with the endpoint permissions you want.

## 1) Create or select a token in Snip

- In Snip iOS, create a token for this GPT.
- Copy the token using **Copy token**.
- Copy the token-free setup text using **Copy setup message**.

Recommended model: one token per GPT for isolated revoke/rotation.

## 2) Configure ChatGPT Actions

1. Open your custom GPT builder.
2. Add an Action and import schema from:
   - `https://<your-public-api>/public/openapi/v2.json`
3. Configure authentication:
   - Use bearer/API-key style auth in the `Authorization` header.
   - Header value format: `Bearer <token>`
   - Paste your Snip token value here.
4. Paste the Snip setup message into GPT Instructions.

Do not paste the token into GPT Instructions.

## 3) Validate integration

Run these checks from the GPT chat:

1. Ask for a permission discovery action.
2. Ask for one allowed read action.
3. Ask for one allowed write action that may require approval.
4. Ask for one disallowed action to confirm permission boundaries.

Expected behavior:

- Missing auth token returns `401`.
- Out-of-scope actions should be declined due to token permissions.
- Submitted actions are processed through submit + poll flow.

## 4) Manage permissions without re-pasting

- Paste the setup message once when first connecting your GPT.
- After that, manage token permissions directly in Snip Token Settings.
- Permission changes apply immediately to the same token used in ChatGPT Actions.
- Re-paste setup instructions only if you intentionally change your instruction strategy, not for normal permission edits.

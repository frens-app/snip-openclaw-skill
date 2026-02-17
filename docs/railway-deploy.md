# Railway Deployment

## API Service

1. Create a Railway project.
2. Add a PostgreSQL service.
3. Add an API service from this repo and set root to `apps/api`.
4. Build command:

```bash
cd ../.. && pnpm install && pnpm --filter @snip/shared build && pnpm --filter @snip/db build && pnpm --filter @snip/api build
```

5. Start command:

```bash
node dist/index.js
```

6. Configure environment variables:

- `DATABASE_URL`
- `ENCRYPTION_KEY`
- `ACCESS_TOKEN_SECRET`
- `REFRESH_TOKEN_PEPPER`
- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `GOOGLE_AUTH_CLIENT_IDS`
- `APPLE_CLIENT_ID`
- `APPLE_AUTH_CLIENT_IDS`
- `API_BASE_URL`
- `APNS_TEAM_ID`
- `APNS_KEY_ID`
- `APNS_BUNDLE_ID`
- `APNS_PRIVATE_KEY`
- `APNS_USE_SANDBOX`

## Post-Deploy

Run from repo root:

```bash
pnpm --filter @snip/db db:generate
pnpm --filter @snip/db db:push
pnpm --filter @snip/db db:seed
```

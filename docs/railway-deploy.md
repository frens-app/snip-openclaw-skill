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
- `SESSION_SECRET`
- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `SPOTIFY_CLIENT_ID`
- `SPOTIFY_CLIENT_SECRET`
- `API_BASE_URL`
- `MOBILE_REDIRECT_URI`

## Post-Deploy

Run from repo root:

```bash
pnpm --filter @snip/db db:generate
pnpm --filter @snip/db db:push
pnpm --filter @snip/db db:seed
```

# Snip

Snip is an API gateway permission layer for AI agents.

## Workspace

- `apps/api`: Fastify API server
- `apps/ios-native`: SwiftUI native iOS app
- `apps/docs`: Next.js docs site (human-readable docs)
- `packages/shared`: shared types/constants
- `packages/db`: Prisma schema and client package

## Quick Start

1. Install dependencies:
```bash
yarn install
```
2. Configure env files:
- `apps/api/.env` (copy from `.env.example`)
- `.env.local` at repo root (copy from `.env.local.example` and set local dev values)
- `apps/ios-native/Config/Debug.xcconfig` (set `API_BASE_URL`, Google client IDs)

Example `.env.local` values for ngrok-backed device testing:
```env
DEV_NGROK_DOMAIN=bli.ngrok.app
DEV_API_PORT=3001
DEV_DOCS_PORT=3002
DEV_WEB_PORT=3003
```
This starts one ngrok agent session with three tunnels:
- `https://api-bli.ngrok.app` -> API (`DEV_API_PORT`)
- `https://docs-bli.ngrok.app` -> Docs (`DEV_DOCS_PORT`)
- `https://web-bli.ngrok.app` -> Web (`DEV_WEB_PORT`)
  (for `DEV_NGROK_DOMAIN=bli.ngrok.app`; generally defaults are `<service>-<base>.<zone>`)

Optional overrides:
```env
DEV_API_NGROK_DOMAIN=api-bli.ngrok.app
DEV_DOCS_NGROK_DOMAIN=docs-bli.ngrok.app
DEV_WEB_NGROK_DOMAIN=web-bli.ngrok.app
# Optional explicit public URL contract:
# PUBLIC_API_BASE_URL=https://api.getsnip.app
# PUBLIC_WEB_BASE_URL=https://getsnip.app
# PUBLIC_DOCS_BASE_URL=https://docs.getsnip.app
# PUBLIC_APP_LINK_HOSTS=getsnip.app
```
3. Start everything from root (recommended):
```bash
yarn urls:sync
```
Then run:
```bash
yarn dev
```
This automatically:
- starts Docker Postgres (`deployments/compose.yml`) via `@snip/infra#up`
- runs Prisma schema sync (`@snip/db#db:push`) using default local `DATABASE_URL=postgresql://postgres:postgres@localhost:5432/snip` if not set
- runs API, docs, and web `dev` tasks (does not start the iOS app)

4. Optional manual DB commands:
```bash
yarn db:generate
yarn db:push
yarn db:seed
```

5. Optional infra controls:
```bash
yarn infra:down
yarn infra:reset
yarn infra:logs
```

6. Optional docs app:
```bash
yarn docs:dev
```
Docs app runs on `http://localhost:3002` and reads API docs from `NEXT_PUBLIC_API_BASE_URL/public/llm-docs/v3`.

7. Native iOS bootstrap:
```bash
xcodegen generate --spec apps/ios-native/project.yml
```
Then open `apps/ios-native/SnipNative.xcodeproj` in Xcode.

## Core Endpoints

- `GET /v3/operations`
- `GET /v3/operations/:operationKey`
- `POST /v3/operation-requests/:providerSlug/:operationSlug`
- `GET /v3/operation-requests/:requestId`
- `GET /public/llm-docs/v3`
- `GET /public/openapi/v3.json`
- `POST /approvals/:id/respond`
- `POST /agents`
- `POST /connections/:apiSlug/initiate`

## Project Intent

Snip is a permission gateway that sits between AI agents and user-connected APIs such as Gmail and Google Calendar.  
The trust boundary is explicit: agents never receive raw upstream OAuth credentials, and instead use opaque tokens issued by Snip.  
Each token is scoped to operation-level permissions with an approval mode (`AUTO`, `MANUAL`, or `BLOCK`) and optional expiry.  
For sensitive actions, Snip can pause an operation request and require user approval, including push-driven approval flows in iOS-native clients.  
In v3, agents discover operation-specific submit paths and send typed semantic `input` while Snip maps provider transport details internally.  
This keeps policy checks, revocation, and audit logging centralized before any upstream API call is executed.  
This gives users a practical least-privilege model for delegating tasks to agents without handing over unrestricted account access.  
See the full architecture and logic write-up in [`docs/architecture/intent-and-logic.md`](docs/architecture/intent-and-logic.md).  
Agent-facing request/response behavior is documented in [`docs/agent-integration.md`](docs/agent-integration.md).

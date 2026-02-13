# Snip

Snip is an API gateway permission layer for AI agents.

## Workspace

- `apps/api`: Fastify API server
- `apps/mobile`: Expo React Native app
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
- `apps/mobile/.env` (copy from `.env.example`)
- `apps/ios-native/Config/Debug.xcconfig` (set `API_BASE_URL`, Google client IDs)
3. Start everything from root (recommended):
```bash
yarn dev
```
This automatically:
- starts Docker Postgres (`deployments/compose.yml`) via `@snip/infra#up`
- runs Prisma schema sync (`@snip/db#db:push`) using default local `DATABASE_URL=postgresql://postgres:postgres@localhost:5432/snip` if not set
- runs API and docs `dev` tasks (does not start Expo/mobile)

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
Docs app runs on `http://localhost:3002` and reads API docs from `NEXT_PUBLIC_API_BASE_URL/public/llm-docs/v1`.

7. Native iOS bootstrap:
```bash
xcodegen generate --spec apps/ios-native/project.yml
```
Then open `apps/ios-native/SnipNative.xcodeproj` in Xcode.

## Core Endpoints

- `POST /proxy`
- `GET /proxy/permissions`
- `GET /public/llm-docs/v1`
- `POST /approvals/:id/respond`
- `POST /tokens`
- `POST /connections/:apiSlug/initiate`

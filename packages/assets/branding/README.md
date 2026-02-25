# Agent Branding

This folder is the source of truth for LLM/agent branding.

## Source file

- `agent-branding.json`: canonical platform-neutral branding definitions.

## Schema

Top-level fields:

- `version`: token schema/data version.
- `fallback`: fallback theme for unknown agents.
- `agents`: array of known agent themes.

Each theme object includes:

- `id`: canonical platform key (for example `OPENAI_CODEX`, `CLAUDE_CODE`).
- `displayName`: human-readable name.
- `logoAsset`: logo path relative to `packages/assets` (or `null` for fallback).
- `colors.gradientStart`
- `colors.gradientEnd`
- `colors.primaryText`
- `colors.secondaryText`
- `colors.surface`
- Optional `colors.border`
- Optional `colors.glow`

## Generation

Run from repo root:

```sh
yarn branding:generate
```

Generated outputs:

- `packages/assets/generated/agent-branding.css`
- `packages/assets/generated/agent-branding.ts`
- `apps/ios-native/Sources/Core/Branding/AgentBranding.generated.swift`

# Snip: Intent and System Logic

## Problem Statement

AI agents are useful when they can operate real tools (email, calendar, playlists, and other APIs), but direct API access is too coarse for most users.  
If an agent is given broad credentials, users lose practical control over what actions are allowed, when approval is needed, and how actions are audited.  
Snip exists to provide a permission gateway that lets users delegate API capabilities without exposing unrestricted upstream credentials.

## Product Intent

Snip is designed to make agent delegation safe enough for daily use by combining:

- Endpoint-level authorization
- Time-bounded opaque tokens
- Configurable approval modes
- Centralized proxied request logging

Current behavior:

- Agents call Snip using a bearer token and discover allowed operations via `GET /v3/operations`.
- Agents submit semantic execution via operation-specific submit paths (`POST /v3/operation-requests/{providerSlug}/{endpointSlug}`) with typed `input`.
- Snip validates token, permission, approval mode, and expiry, then executes asynchronously.
- Agents poll `GET /v3/operation-requests/{requestId}` for status/result codes (for example `SUCCESS`, `NO_PERMISSION`, `TIMEOUT`).

Planned behavior:

- Expand provider coverage and richer policy controls while keeping the same permission gateway model.

## Trust Model and Threat Model

Snip enforces a clear trust boundary:

- User trust boundary: user authorizes Snip to hold upstream credentials and enforce policy.
- Agent trust boundary: agent receives only an opaque token, not provider OAuth secrets.
- Upstream trust boundary: provider APIs are called by Snip only after policy checks.

Threats addressed today:

- Over-broad delegation to an agent
- Accidental sensitive actions without approval
- Lack of action traceability after agent execution

Threats partially addressed or out of scope:

- Full formal verification of all policy paths
- Complete prevention of compromised user devices
- Advanced anomaly detection across all agent behaviors (future direction)

## Core Entities

`User`

- Human account that owns connected APIs, agent tokens, and approvals.

`UserApiConnection`

- Stores a user's provider connection metadata and encrypted OAuth token material.
- Includes state fields such as active/revoked timestamps and optional user context.

`AgentToken`

- Opaque token presented by an agent to call Snip.
- Token secret is immutable once issued; token can be revoked.

`AgentPermission`

- Grants an `AgentToken` access to a specific endpoint and approval mode.
- Can include per-permission expiry.

`ProxiedRequest`

- Audit record for each proxied request attempt and outcome.
- Captures method/url, result code, timing, and request/response payload summaries.

`ApprovalRequest`

- Represents a user approval decision for a proxied request requiring `MANUAL`.
- Tracks pending/approved/denied/expired lifecycle state.

## Request Lifecycle

For each operation submit call (`POST /v3/operation-requests/{providerSlug}/{endpointSlug}`), Snip follows this logic:

1. Validate bearer token and token state (exists, not revoked, not expired).
2. Resolve operation contract by `operationKey` and map semantic input to provider transport shape.
3. Load matching `AgentPermission` and enforce permission/expiry checks.
4. Apply approval mode:
   - `BLOCK`: return blocked result immediately.
   - `MANUAL`: create approval request and keep request status `PENDING` until user decision/timeout.
   - `AUTO`: continue without manual approval.
5. Resolve user API connection and decrypt upstream credentials.
6. Forward request to upstream provider.
7. Store `ProxiedRequest` audit record and return submit metadata (`requestId`, status, polling hints).

## Approval Logic

Current behavior:

- `MANUAL` creates an approval request and sends push notifications to registered user devices.
- Request status stays `PENDING` and clients poll for up to 90 seconds.
- Approval states include `PENDING`, `APPROVED`, `DENIED`, and `EXPIRED`.
- If approval is not received in time, proxied request status becomes `TIMEOUT`.

Planned behavior:

- Expand approval UX and policy granularity without changing the core approval mode model.

## Token Lifecycle and Safety

Current behavior:

- `AgentToken` secret is immutable after issuance.
- Permissions on a token are editable (add/remove endpoints, change approval mode, update permission expiry).
- Token revocation is a hard stop; revoked tokens can no longer proxy requests.
- Connection revocation is tracked separately at connection level.

Why this model:

- Immutable secret keeps token handling simple and auditable.
- Editable permissions allow least-privilege refinement without forcing token rotation for every policy change.

## OAuth Connection Model

Current behavior:

- User initiates provider auth through Snip connection routes.
- Snip handles OAuth callback and stores encrypted provider tokens.
- Accepted provider scopes are captured on connection records.
- Disconnect/revoke semantics are tracked on the connection so access can be disabled and later reactivated.

Planned behavior:

- Additional providers and scope templates will expand, while preserving the same connection and permission gateway flow.

## Auditing and Observability

What is logged today:

- Proxied request metadata (method, endpoint/URL, result, timing)
- Approval request lifecycle and decisions
- Token and permission relationships needed for traceability

What is not guaranteed:

- Full immutable forensic event stream outside the primary application datastore
- End-to-end distributed tracing across every upstream provider

Operational intent:

- Ensure users and operators can answer: what was attempted, why it was allowed/blocked, and what happened upstream.

## Why Fastify (not tRPC) for the gateway core

Snip keeps a Fastify HTTP API as the core gateway because:

- The interface is public and agent-facing (not TypeScript-only clients).
- OAuth callbacks, proxy semantics, and approval timeouts are HTTP-native concerns.
- Agents and external tools benefit from stable REST-style submit/poll endpoints and explicit status/result contracts.

tRPC can still be useful for internal, first-party typed surfaces, but the gateway boundary is intentionally transport-agnostic and HTTP-first.

## Non-Goals

- Replace all external API safety concerns with a single mechanism
- Guarantee perfect prevention of every malicious or compromised agent behavior
- Treat current implementation as a formal security proof
- Force users into one identity provider or one client platform

## Future Directions

- Native iOS client maturation
- Expanded MCP/tooling integration for easier agent interoperability
- Risk-based policy scoring and adaptive approval requirements
- Broader provider registry with reusable permission templates

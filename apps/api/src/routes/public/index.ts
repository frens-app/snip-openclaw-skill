import fs from "node:fs/promises"
import { createRequire } from "node:module"
import path from "node:path"
import type { FastifyPluginAsync } from "fastify"
import { PROVIDER_REGISTRY } from "@snip/api-contracts"
import { config } from "../../config.js"

const require = createRequire(import.meta.url)

function openApiCandidates(): string[] {
  const candidates: string[] = []

  try {
    const contractsEntryPath = require.resolve("@snip/api-contracts")
    candidates.push(path.resolve(path.dirname(contractsEntryPath), "../generated/openapi/openapi.v3.json"))
  } catch {
    // Ignore package resolution failures and continue with cwd-based fallbacks.
  }

  candidates.push(path.resolve(process.cwd(), "packages/api-contracts/generated/openapi/openapi.v3.json"))
  candidates.push(path.resolve(process.cwd(), "../../packages/api-contracts/generated/openapi/openapi.v3.json"))

  return [...new Set(candidates)]
}

async function readOpenApiV3Document(): Promise<Record<string, unknown> | null> {
  for (const candidatePath of openApiCandidates()) {
    try {
      const raw = await fs.readFile(candidatePath, "utf8")
      return JSON.parse(raw) as Record<string, unknown>
    } catch {
      // Try next candidate.
    }
  }

  return null
}

function submitPathForOperation(apiSlug: string, operationSlug: string): string {
  return `/v3/operation-requests/${apiSlug}/${operationSlug}`
}

const publicRoutes: FastifyPluginAsync = async (app) => {
  app.get("/openapi/v3.json", async (request, reply) => {
    reply.header("Cache-Control", "no-store, max-age=0")
    const document = await readOpenApiV3Document()
    if (document) {
      const forwardedProto = request.headers["x-forwarded-proto"]
      const protoHeader =
        typeof forwardedProto === "string" ? forwardedProto : Array.isArray(forwardedProto) ? forwardedProto[0] : undefined
      const proto = protoHeader?.split(",")[0]?.trim()
      const host = request.headers.host
      const requestDerivedBaseUrl = proto && host ? `${proto}://${host}` : null
      const apiBaseUrl = (requestDerivedBaseUrl ?? config.apiBaseUrl).replace(/\/+$/, "")
      return reply.send({
        ...document,
        servers: [{ url: apiBaseUrl }]
      })
    }

    return reply.status(503).send({
      message: "OpenAPI v3 document is unavailable. Run `yarn contracts:build`.",
    })
  })

  app.get("/llm-docs/v3", async () => {
    return {
      name: "Snip",
      version: "v3",
      description:
        "Snip v3 semantic operation contracts for typed execution, polling, and recovery-aware schema refresh.",
      apiBaseUrl: config.apiBaseUrl,
      auth: {
        type: "bearer",
        header: "Authorization: Bearer snip_<token>",
        tokenPrefix: "snip_",
        notes: [
          "Tokens are opaque and user-scoped.",
          "Use GET /v3/operations to discover token-allowed operations and schemaSetHash.",
          "Use each operation's submitPath when submitting requests.",
        ],
      },
      endpoints: {
        operations: {
          method: "GET",
          path: "/v3/operations",
          description: "Lists token-allowed operations with cache TTL and schemaSetHash.",
        },
        operationDetail: {
          method: "GET",
          path: "/v3/operations/{operationKey}",
          description: "Returns input and response schemas for a single operation.",
        },
        operationSubmitTemplate: {
          method: "POST",
          pathTemplate: "/v3/operation-requests/{providerSlug}/{operationSlug}",
          requestBodyShape: {
            required: ["input"],
            optional: ["threadId", "threadType", "clientSchemaSetHash"]
          },
          description: "Submit to the operation-specific submitPath from GET /v3/operations.",
          responseSchemaId: "operation.v3.submit.response",
        },
        operationResult: {
          method: "GET",
          path: "/v3/operation-requests/{requestId}",
          responseSchemaId: "operation.v3.poll.response",
        },
        openApi: {
          method: "GET",
          path: "/public/openapi/v3.json",
        },
      },
      behaviors: {
        approvals: {
          manualModeTimeoutSeconds: 90,
          notes: [
            "Submitted requests return immediately. Poll request status until terminal.",
            "If the user does not respond in time, result is TIMEOUT.",
            "Do not narrate completion when completionState is NOT_COMPLETED (or status is PENDING_USER_APPROVAL/PENDING_EXECUTION).",
            "When status is PENDING_USER_APPROVAL, the user must manually approve the request in Snip before execution can continue.",
            "When status is UNSUPPORTED_OPERATION, do not retry automatically; the client app must be updated to support that operation key.",
            "Only narrate success when completionState is SUCCEEDED and status is SUCCESS.",
            "If completionState is FAILED, explain result.resultReason and ask for next action."
          ],
        },
        schemaRefresh: {
          notes: [
            "Cache operations for cacheTtlSeconds per conversation.",
            "If currentSchemaSetHash in error payload differs from cached schemaSetHash, refresh GET /v3/operations.",
          ]
        },
        routeSelection: {
          notes: [
            "Each operation includes submitPath; do not reconstruct submit URLs manually.",
            "Submit request body contains input + optional thread/client schema fields."
          ]
        }
      },
      supportedApis: PROVIDER_REGISTRY.map((api) => ({
        apiName: api.name,
        apiSlug: api.slug,
        baseUrl: api.baseUrl,
        iconUrl: api.iconUrl,
        defaultAutoPollIntervalMs: api.defaultAutoPollIntervalMs,
        defaultExecutionLocation: api.defaultExecutionLocation,
        defaultAuthorityMode: api.defaultAuthorityMode,
        operations: api.endpoints.map((operation) => ({
          operationKey: operation.key,
          operationSlug: operation.slug,
          displayName: operation.displayName ?? null,
          httpMethod: operation.httpMethod,
          pathPattern: operation.pathPattern,
          operationType: operation.operationType,
          defaultApprovalMode: operation.defaultApprovalMode,
          validApprovalModes: operation.validApprovalModes,
          autoPollIntervalMs: operation.autoPollIntervalMs ?? null,
          executionLocation: operation.executionLocation,
          authorityMode: operation.authorityMode,
          description: operation.description,
          requestBodySchemaId: operation.requestBodySchemaId,
          querySchemaId: operation.querySchemaId,
          pathParamsSchemaId: operation.pathParamsSchemaId,
          operationArgsSchemaId: operation.operationArgsSchemaId,
          responseSchemaId: operation.responseSchemaId,
          submitPath: submitPathForOperation(api.slug, operation.slug),
        })),
      })),
      examples: [
        {
          name: "List operations (v3)",
          curl: "curl -H 'Authorization: Bearer snip_xxx' https://api.snip.app/v3/operations",
        },
        {
          name: "Submit operation request (v3)",
          curl:
            "curl -X POST https://api.snip.app/v3/operation-requests/google-calendar/events.insert -H 'Authorization: Bearer snip_xxx' -H 'Content-Type: application/json' -d '{\"input\":{\"calendarId\":\"primary\",\"summary\":\"Snip demo\",\"start\":{\"dateTime\":\"2026-02-20T10:00:00-05:00\",\"timeZone\":\"America/New_York\"},\"end\":{\"dateTime\":\"2026-02-20T10:30:00-05:00\",\"timeZone\":\"America/New_York\"}},\"clientSchemaSetHash\":\"<from-list-operations>\"}'",
        },
      ],
    }
  })
}

export default publicRoutes

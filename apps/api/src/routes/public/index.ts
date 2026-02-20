import fs from "node:fs/promises"
import { createRequire } from "node:module"
import path from "node:path"
import type { FastifyPluginAsync } from "fastify"
import { prisma } from "@snip/db"
import { PROVIDER_REGISTRY } from "@snip/api-contracts"
import { config } from "../../config.js"

const require = createRequire(import.meta.url)

function openApiCandidates(): string[] {
  const candidates: string[] = []

  try {
    const contractsEntryPath = require.resolve("@snip/api-contracts")
    candidates.push(path.resolve(path.dirname(contractsEntryPath), "../generated/openapi/openapi.v2.json"))
  } catch {
    // Ignore package resolution failures and continue with cwd-based fallbacks.
  }

  candidates.push(path.resolve(process.cwd(), "packages/api-contracts/generated/openapi/openapi.v2.json"))
  candidates.push(path.resolve(process.cwd(), "../../packages/api-contracts/generated/openapi/openapi.v2.json"))

  return [...new Set(candidates)]
}

async function readOpenApiV2Document(): Promise<Record<string, unknown> | null> {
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

const publicRoutes: FastifyPluginAsync = async (app) => {
  app.get("/openapi/v2.json", async (request, reply) => {
    const document = await readOpenApiV2Document()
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
      message: "OpenAPI v2 document is unavailable. Run `yarn contracts:build`.",
    })
  })

  app.get("/llm-docs/v2", async () => {
    return {
      name: "Snip",
      version: "v2",
      description:
        "Snip v2 API contracts for proxy request submission, polling, and endpoint-specific validation.",
      apiBaseUrl: config.apiBaseUrl,
      auth: {
        type: "bearer",
        header: "Authorization: Bearer snip_<token>",
        tokenPrefix: "snip_",
        notes: [
          "Tokens are opaque and user-scoped.",
          "Use GET /v2/proxy-requests/permissions before submitting requests.",
        ],
      },
      endpoints: {
        proxySubmit: {
          method: "POST",
          path: "/v2/proxy-requests",
          requestSchemaId: "proxy.v2.submit.request",
          responseSchemaId: "proxy.v2.submit.response",
        },
        proxyResult: {
          method: "GET",
          path: "/v2/proxy-requests/{requestId}",
          responseSchemaId: "proxy.v2.poll.response",
        },
        permissions: {
          method: "GET",
          path: "/v2/proxy-requests/permissions",
          responseSchemaId: "proxy.v2.permissions.response",
          description: "Returns all endpoints available to the presented agent token.",
        },
        catalogProviderEndpoints: {
          method: "GET",
          path: "/v2/catalog/providers/{providerSlug}/endpoints",
          description: "Returns token-available endpoints for a single provider, including embedded request/response schemas.",
        },
        catalogEndpointDetail: {
          method: "GET",
          path: "/v2/catalog/endpoints/{endpointKey}",
          description: "Returns full schema details for one token-available endpoint.",
        },
        openApi: {
          method: "GET",
          path: "/public/openapi/v2.json",
        },
      },
      behaviors: {
        approvals: {
          manualModeTimeoutSeconds: 90,
          notes: [
            "Submitted requests return immediately. Poll request status until terminal.",
            "If the user does not respond in time, result is TIMEOUT.",
          ],
        },
      },
      supportedApis: PROVIDER_REGISTRY.map((api) => ({
        apiName: api.name,
        apiSlug: api.slug,
        baseUrl: api.baseUrl,
        iconUrl: api.iconUrl,
        defaultExecutionLocation: api.defaultExecutionLocation,
        defaultAuthorityMode: api.defaultAuthorityMode,
        endpoints: api.endpoints.map((endpoint) => ({
          endpointSlug: endpoint.slug,
          httpMethod: endpoint.httpMethod,
          pathPattern: endpoint.pathPattern,
          operationType: endpoint.operationType,
          defaultApprovalMode: endpoint.defaultApprovalMode,
          validApprovalModes: endpoint.validApprovalModes,
          executionLocation: endpoint.executionLocation,
          authorityMode: endpoint.authorityMode,
          description: endpoint.description,
          requestBodySchemaId: endpoint.requestBodySchemaId,
          querySchemaId: endpoint.querySchemaId,
          pathParamsSchemaId: endpoint.pathParamsSchemaId,
          responseSchemaId: endpoint.responseSchemaId,
        })),
      })),
      examples: [
        {
          name: "List permissions (v2)",
          curl: "curl -H 'Authorization: Bearer snip_xxx' https://api.snip.app/v2/proxy-requests/permissions",
        },
        {
          name: "Submit proxy request (v2)",
          curl:
            "curl -X POST https://api.snip.app/v2/proxy-requests -H 'Authorization: Bearer snip_xxx' -H 'Content-Type: application/json' -d '{\"endpoint\":\"/reminders\",\"method\":\"POST\",\"body\":{\"title\":\"Buy milk\"}}'",
        },
      ],
    }
  })

  app.get("/llm-docs/v1", async () => {
    const apis = await prisma.api.findMany({
      include: {
        endpoints: {
          orderBy: [{ httpMethod: "asc" }, { slug: "asc" }]
        }
      },
      orderBy: {
        name: "asc"
      }
    })

    return {
      name: "Snip",
      version: "v1",
      description:
        "Snip is an API gateway permission layer for AI agents. Agents submit proxied requests and poll for completion using an opaque token.",
      apiBaseUrl: config.apiBaseUrl,
      auth: {
        type: "bearer",
        header: "Authorization: Bearer snip_<token>",
        tokenPrefix: "snip_",
        notes: [
          "Tokens are opaque and user-scoped.",
          "Use GET /v1/proxy-requests/permissions to discover allowed actions before calling POST /v1/proxy-requests."
        ]
      },
      endpoints: {
        proxySubmit: {
          method: "POST",
          path: "/v1/proxy-requests",
          request: {
            endpoint: "string (required) e.g. /calendar/v3/calendars/primary/events",
            method: "GET|POST|PUT|PATCH|DELETE (optional, and can be omitted for non-HTTP local actions)",
            body: "object (optional)",
            query: "object (optional)",
            threadId: "string (optional)",
            threadType: "string (optional)"
          },
          response: {
            requestId: "string",
            status:
              "PENDING|SUCCESS|USER_DECLINED|NO_PERMISSION|BLOCKED|RATE_LIMITED|EXPIRED|UPSTREAM_ERROR|TIMEOUT",
            pollTimeoutSeconds: "number",
            recommendedPollIntervalSeconds: "number"
          }
        },
        proxyResult: {
          method: "GET",
          path: "/v1/proxy-requests/{requestId}",
          response: {
            status:
              "PENDING|SUCCESS|USER_DECLINED|NO_PERMISSION|BLOCKED|RATE_LIMITED|EXPIRED|UPSTREAM_ERROR|TIMEOUT",
            pollAgainAfterSeconds: "number",
            result: {
              requestUrl: "string",
              requestBody: "object|null",
              responseBody: "object|null",
              resultReason: "string",
              userContext: "string|null"
            }
          }
        },
        permissions: {
          method: "GET",
          path: "/v1/proxy-requests/permissions",
          description: "Returns all endpoints available to the presented agent token."
        }
      },
      behaviors: {
        approvals: {
          manualModeTimeoutSeconds: 90,
          notes: [
            "Submitted requests return immediately. Poll request status until terminal.",
            "If the user does not respond in time, result is TIMEOUT."
          ]
        },
        resultCodes: [
          "PENDING",
          "SUCCESS",
          "USER_DECLINED",
          "NO_PERMISSION",
          "BLOCKED",
          "RATE_LIMITED",
          "EXPIRED",
          "UPSTREAM_ERROR",
          "TIMEOUT"
        ]
      },
      supportedApis: apis.map((api) => ({
        apiName: api.name,
        apiSlug: api.slug,
        baseUrl: api.baseUrl,
        iconUrl: api.iconUrl,
        endpoints: api.endpoints.map((endpoint) => ({
          endpointSlug: endpoint.slug,
          httpMethod: endpoint.httpMethod,
          method: endpoint.httpMethod ?? "ACTION",
          pathPattern: endpoint.pathPattern,
          operationType: endpoint.operationType,
          dangerLevel: endpoint.operationType,
          defaultApprovalMode: endpoint.defaultApprovalMode,
          validApprovalModes: endpoint.validApprovalModes,
          description: endpoint.description
        }))
      })),
      examples: [
        {
          name: "List permissions",
          curl: "curl -H 'Authorization: Bearer snip_xxx' https://api.snip.app/v1/proxy-requests/permissions"
        },
        {
          name: "Submit proxy request",
          curl: "curl -X POST https://api.snip.app/v1/proxy-requests -H 'Authorization: Bearer snip_xxx' -H 'Content-Type: application/json' -d '{\"endpoint\":\"/v1/me/playlists\",\"method\":\"GET\"}'"
        },
        {
          name: "Poll proxy request result",
          curl: "curl -H 'Authorization: Bearer snip_xxx' https://api.snip.app/v1/proxy-requests/<request_id>"
        },
        {
          name: "Create Google Calendar event",
          curl: "curl -X POST https://api.snip.app/v1/proxy-requests -H 'Authorization: Bearer snip_xxx' -H 'Content-Type: application/json' -d '{\"endpoint\":\"/calendar/v3/calendars/primary/events\",\"method\":\"POST\",\"query\":{\"sendUpdates\":\"all\"},\"body\":{\"summary\":\"Snip demo\",\"description\":\"Created via Snip proxy\",\"start\":{\"dateTime\":\"2026-02-20T10:00:00-05:00\",\"timeZone\":\"America/New_York\"},\"end\":{\"dateTime\":\"2026-02-20T10:30:00-05:00\",\"timeZone\":\"America/New_York\"}}}'"
        }
      ]
    }
  })
}

export default publicRoutes

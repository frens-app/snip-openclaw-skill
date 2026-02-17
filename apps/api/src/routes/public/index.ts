import type { FastifyPluginAsync } from "fastify"
import { prisma } from "@snip/db"
import { config } from "../../config.js"

const publicRoutes: FastifyPluginAsync = async (app) => {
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
        "Snip is an API gateway permission layer for AI agents. Agents call a single proxy endpoint with an opaque token.",
      apiBaseUrl: config.apiBaseUrl,
      auth: {
        type: "bearer",
        header: "Authorization: Bearer snip_<token>",
        tokenPrefix: "snip_",
        notes: [
          "Tokens are opaque and user-scoped.",
          "Use GET /proxy/permissions to discover allowed actions before calling POST /proxy."
        ]
      },
      endpoints: {
        proxy: {
          method: "POST",
          path: "/proxy",
          request: {
            endpoint: "string (required) e.g. /calendar/v3/calendars/primary/events",
            method: "GET|POST|PUT|PATCH|DELETE (optional, and can be omitted for non-HTTP local actions)",
            body: "object (optional)",
            query: "object (optional)",
            threadId: "string (optional)",
            threadType: "string (optional)"
          },
          response: {
            requestUrl: "string",
            requestBody: "object|null",
            responseBody: "object|null",
            result:
              "SUCCESS|USER_DECLINED|NO_PERMISSION|BLOCKED|RATE_LIMITED|EXPIRED|UPSTREAM_ERROR|TIMEOUT",
            resultReason: "string",
            userContext: "string|null"
          }
        },
        permissions: {
          method: "GET",
          path: "/proxy/permissions",
          description: "Returns all endpoints available to the presented agent token."
        }
      },
      behaviors: {
        approvals: {
          manualModeTimeoutSeconds: 90,
          notes: [
            "Requests can block for up to 90 seconds while waiting for user approval.",
            "If the user does not respond in time, result is TIMEOUT."
          ]
        },
        resultCodes: [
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
          curl: "curl -H 'Authorization: Bearer snip_xxx' https://api.snip.app/proxy/permissions"
        },
        {
          name: "Proxy request",
          curl: "curl -X POST https://api.snip.app/proxy -H 'Authorization: Bearer snip_xxx' -H 'Content-Type: application/json' -d '{\"endpoint\":\"/v1/me/playlists\",\"method\":\"GET\"}'"
        },
        {
          name: "Create Google Calendar event",
          curl: "curl -X POST https://api.snip.app/proxy -H 'Authorization: Bearer snip_xxx' -H 'Content-Type: application/json' -d '{\"endpoint\":\"/calendar/v3/calendars/primary/events\",\"method\":\"POST\",\"query\":{\"sendUpdates\":\"all\"},\"body\":{\"summary\":\"Snip demo\",\"description\":\"Created via Snip proxy\",\"start\":{\"dateTime\":\"2026-02-20T10:00:00-05:00\",\"timeZone\":\"America/New_York\"},\"end\":{\"dateTime\":\"2026-02-20T10:30:00-05:00\",\"timeZone\":\"America/New_York\"}}}'"
        }
      ]
    }
  })
}

export default publicRoutes

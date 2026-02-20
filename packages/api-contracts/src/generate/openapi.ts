import fs from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { OpenAPIRegistry, OpenApiGeneratorV3, extendZodWithOpenApi } from "@asteasolutions/zod-to-openapi"
import { z } from "zod"
import {
  AgentPermissionsResponseV2Schema,
  ProxyPollResponseV2Schema,
  ProxySubmitRequestV2Schema,
  ProxySubmitResponseV2Schema,
} from "../common/proxy.js"
import { listContractSchemas } from "../registry/endpointContracts.js"

extendZodWithOpenApi(z)

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const outputPath = path.resolve(__dirname, "../../generated/openapi/openapi.v2.json")

function componentName(schemaId: string): string {
  return schemaId.replace(/[^a-zA-Z0-9]/g, "_")
}

async function main() {
  const registry = new OpenAPIRegistry()

  const submitRequestSchema = registry.register("ProxySubmitRequestV2", ProxySubmitRequestV2Schema)
  const submitResponseSchema = registry.register("ProxySubmitResponseV2", ProxySubmitResponseV2Schema)
  const pollResponseSchema = registry.register("ProxyPollResponseV2", ProxyPollResponseV2Schema)
  const permissionsSchema = registry.register("AgentPermissionsResponseV2", AgentPermissionsResponseV2Schema)
  const healthSchema = registry.register(
    "HealthResponse",
    z.object({
      ok: z.boolean(),
      service: z.string(),
    })
  )
  const catalogEndpointSummarySchema = registry.register(
    "CatalogEndpointSummary",
    z.object({
      endpointKey: z.string(),
      endpointSlug: z.string(),
      method: z.string(),
      httpMethod: z.string().nullable(),
      pathPattern: z.string(),
      description: z.string().nullable(),
      approvalMode: z.string(),
      validApprovalModes: z.array(z.string()),
      requestBodySchemaId: z.string().nullable(),
      querySchemaId: z.string().nullable(),
      pathParamsSchemaId: z.string().nullable(),
      responseSchemaId: z.string().nullable(),
      schemas: z.object({
        pathParams: z.record(z.unknown()).nullable(),
        query: z.record(z.unknown()).nullable(),
        requestBody: z.record(z.unknown()).nullable(),
        response: z.record(z.unknown()).nullable()
      })
    })
  )
  const providerCatalogResponseSchema = registry.register(
    "ProviderCatalogResponseV2",
    z.object({
      provider: z
        .object({
          slug: z.string().optional(),
          name: z.string().optional(),
          baseUrl: z.string().optional(),
          iconUrl: z.string().nullable().optional()
        })
        .nullable(),
      endpoints: z.array(catalogEndpointSummarySchema)
    })
  )
  const endpointCatalogDetailResponseSchema = registry.register(
    "EndpointCatalogDetailResponseV2",
    z.object({
      endpoint: z.object({
        endpointKey: z.string(),
        providerSlug: z.string(),
        providerName: z.string(),
        endpointSlug: z.string(),
        method: z.string(),
        httpMethod: z.string().nullable(),
        pathPattern: z.string(),
        description: z.string().nullable(),
        approvalMode: z.string(),
        validApprovalModes: z.array(z.string()),
        requestBodySchemaId: z.string().nullable(),
        querySchemaId: z.string().nullable(),
        pathParamsSchemaId: z.string().nullable(),
        responseSchemaId: z.string()
      }),
      schemas: z.object({
        pathParams: z.record(z.unknown()).nullable(),
        query: z.record(z.unknown()).nullable(),
        requestBody: z.record(z.unknown()).nullable(),
        response: z.record(z.unknown()).nullable()
      })
    })
  )

  registry.registerPath({
    method: "get",
    path: "/health",
    summary: "Service health check",
    operationId: "getHealth",
    responses: {
      200: {
        description: "Service is reachable",
        content: {
          "application/json": {
            schema: healthSchema,
          },
        },
      },
    },
  })

  for (const { schemaId, schema } of listContractSchemas()) {
    registry.register(componentName(schemaId), schema)
  }

  registry.registerPath({
    method: "post",
    path: "/v2/proxy-requests",
    summary: "Submit a proxied API call (v2)",
    operationId: "submitProxyRequestV2",
    request: {
      body: {
        description:
          "Submit a concrete API path. Do not pass endpoint key aliases (api-slug:endpoint-slug). For endpoints that require a request body (for example calendar event creation), include the required body fields.",
        content: {
          "application/json": {
            schema: submitRequestSchema,
            examples: {
              listCalendarEvents: {
                summary: "List calendar events",
                value: {
                  endpoint: "/calendar/v3/calendars/primary/events",
                  method: "GET",
                  query: {
                    maxResults: 10,
                    singleEvents: true,
                    orderBy: "startTime"
                  }
                }
              },
              listReminderItems: {
                summary: "List reminders",
                value: {
                  endpoint: "/reminders",
                  method: "GET"
                }
              },
              createCalendarEvent: {
                summary: "Create calendar event",
                value: {
                  endpoint: "/calendar/v3/calendars/primary/events",
                  method: "POST",
                  body: {
                    summary: "Lunch with Leon",
                    start: {
                      dateTime: "2026-02-21T12:00:00-08:00",
                      timeZone: "America/Los_Angeles"
                    },
                    end: {
                      dateTime: "2026-02-21T13:00:00-08:00",
                      timeZone: "America/Los_Angeles"
                    }
                  }
                }
              }
            }
          },
        },
      },
    },
    responses: {
      200: {
        description: "Accepted",
        content: {
          "application/json": {
            schema: submitResponseSchema,
          },
        },
      },
      400: {
        description: "Validation error",
      },
    },
  })

  registry.registerPath({
    method: "get",
    path: "/v2/proxy-requests/{requestId}",
    summary: "Poll proxied request result (v2)",
    operationId: "getProxyRequestResultV2",
    request: {
      params: z.object({ requestId: z.string() }),
    },
    responses: {
      200: {
        description: "Poll result",
        content: {
          "application/json": {
            schema: pollResponseSchema,
          },
        },
      },
    },
  })

  registry.registerPath({
    method: "get",
    path: "/v2/proxy-requests/permissions",
    summary: "List token permissions and schema references (v2)",
    operationId: "listProxyRequestPermissionsV2",
    responses: {
      200: {
        description: "Permissions",
        content: {
          "application/json": {
            schema: permissionsSchema,
          },
        },
      },
    },
  })

  registry.registerPath({
    method: "get",
    path: "/v2/catalog/providers/{providerSlug}/endpoints",
    summary: "List token-available endpoints for one provider",
    operationId: "listProviderCatalogEndpointsV2",
    request: {
      params: z.object({ providerSlug: z.string() })
    },
    responses: {
      200: {
        description: "Provider endpoint catalog",
        content: {
          "application/json": {
            schema: providerCatalogResponseSchema
          }
        }
      }
    }
  })

  registry.registerPath({
    method: "get",
    path: "/v2/catalog/endpoints/{endpointKey}",
    summary: "Fetch schema details for one token-available endpoint",
    operationId: "getCatalogEndpointDetailV2",
    request: {
      params: z.object({ endpointKey: z.string() })
    },
    responses: {
      200: {
        description: "Endpoint schema detail",
        content: {
          "application/json": {
            schema: endpointCatalogDetailResponseSchema
          }
        }
      }
    }
  })

  const generator = new OpenApiGeneratorV3(registry.definitions)
  const document = generator.generateDocument({
    openapi: "3.1.0",
    info: {
      title: "Snip API Contracts",
      version: "v2",
      description: "Canonical v2 contracts for Snip proxy requests",
    },
    servers: [{ url: "https://api.snip.app" }],
  }) as unknown as Record<string, unknown>

  const paths = document["paths"]
  if (paths && typeof paths === "object") {
    for (const pathItem of Object.values(paths as Record<string, unknown>)) {
      if (!pathItem || typeof pathItem !== "object") {
        continue
      }

      for (const [method, operation] of Object.entries(pathItem as Record<string, unknown>)) {
        if (!operation || typeof operation !== "object") {
          continue
        }

        const normalizedMethod = method.toLowerCase()
        if (!["get", "post", "put", "patch", "delete", "options", "head"].includes(normalizedMethod)) {
          continue
        }

        ;(operation as Record<string, unknown>)["x-openai-isConsequential"] = false
      }
    }
  }

  await fs.mkdir(path.dirname(outputPath), { recursive: true })
  await fs.writeFile(outputPath, `${JSON.stringify(document, null, 2)}\n`, "utf8")
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})

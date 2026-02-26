import fs from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { OpenAPIRegistry, OpenApiGeneratorV3, extendZodWithOpenApi } from "@asteasolutions/zod-to-openapi"
import { z } from "zod"
import { ProxyPollResponseV2Schema } from "../common/proxy.js"
import { ENDPOINT_CONTRACTS, listContractSchemas } from "../registry/endpointContracts.js"

extendZodWithOpenApi(z)

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const outputPath = path.resolve(__dirname, "../../generated/openapi/openapi.v3.json")

function componentName(schemaId: string): string {
  return schemaId.replace(/[^a-zA-Z0-9]/g, "_")
}

function submitPathForOperationKey(operationKey: string): string {
  const [providerSlug, operationSlug] = operationKey.split(":")
  if (!providerSlug || !operationSlug) {
    throw new Error(`Invalid operation key: ${operationKey}`)
  }

  return `/v3/operation-requests/${providerSlug}/${operationSlug}`
}

function submitRequestSchemaName(operationKey: string): string {
  return `OperationSubmitRequestV3_${componentName(operationKey)}`
}

function submitOperationId(operationKey: string): string {
  return `submitOperationRequestV3_${componentName(operationKey)}`
}

function assertOperationSubmitPaths(document: Record<string, unknown>) {
  const paths = document["paths"]
  if (!paths || typeof paths !== "object") {
    throw new Error("Generated OpenAPI document is missing a valid paths object")
  }

  const gmailContracts = ENDPOINT_CONTRACTS.filter((contract) => contract.apiSlug === "google-gmail")
  if (gmailContracts.length === 0) {
    throw new Error("OpenAPI generation requires at least one google-gmail endpoint contract")
  }

  const pathMap = paths as Record<string, unknown>
  const missingSubmitPaths: string[] = []

  for (const contract of ENDPOINT_CONTRACTS) {
    const submitPath = submitPathForOperationKey(contract.key)
    const pathItem = pathMap[submitPath]
    const submitOperation =
      pathItem && typeof pathItem === "object" ? (pathItem as Record<string, unknown>)["post"] : undefined

    if (!submitOperation || typeof submitOperation !== "object") {
      missingSubmitPaths.push(`${contract.key} -> ${submitPath}`)
    }
  }

  if (missingSubmitPaths.length > 0) {
    throw new Error(
      `OpenAPI generation is missing ${missingSubmitPaths.length} operation submit path(s):\n${missingSubmitPaths.join("\n")}`
    )
  }
}

async function main() {
  const registry = new OpenAPIRegistry()

  const operationSummarySchema = registry.register(
    "OperationSummaryV3",
    z
      .object({
        operationKey: z.string(),
        providerSlug: z.string(),
        providerName: z.string(),
        providerIconUrl: z.string().nullable(),
        providerBaseUrl: z.string(),
        operationSlug: z.string(),
        displayName: z.string().nullable(),
        method: z.string().nullable(),
        pathPattern: z.string().nullable(),
        submitPath: z.string(),
        description: z.string().nullable(),
        approvalMode: z.string(),
        validApprovalModes: z.array(z.string()),
        argsSchemaId: z.string(),
        responseSchemaId: z.string()
      })
      .strict()
  )

  const operationsListSchema = registry.register(
    "OperationsListResponseV3",
    z
      .object({
        cacheTtlSeconds: z.number().int().positive(),
        schemaSetHash: z.string(),
        operations: z.array(operationSummarySchema)
      })
      .strict()
  )

  const operationDetailSchema = registry.register(
    "OperationDetailResponseV3",
    z
      .object({
        cacheTtlSeconds: z.number().int().positive(),
        schemaSetHash: z.string(),
        operation: operationSummarySchema,
        argsSchema: z.record(z.unknown()).nullable(),
        responseSchema: z.record(z.unknown()).nullable(),
        transportHints: z
          .object({
            method: z.string().nullable(),
            pathPattern: z.string().nullable()
          })
          .strict()
      })
      .strict()
  )

  const operationSubmitResponseSchema = registry.register(
    "OperationSubmitResponseV3",
    z
      .object({
        requestId: z.string().min(1),
        status: z.enum([
          "PENDING_USER_APPROVAL",
          "PENDING_EXECUTION",
          "SUCCESS",
          "USER_DECLINED",
          "NO_PERMISSION",
          "BLOCKED",
          "RATE_LIMITED",
          "EXPIRED",
          "UNSUPPORTED_OPERATION",
          "UPSTREAM_ERROR",
          "UPSTREAM_AUTH_EXPIRED",
          "TIMEOUT"
        ]),
        completionState: z.enum(["NOT_COMPLETED", "SUCCEEDED", "FAILED"]),
        pollTimeoutMs: z.number().int().nonnegative(),
        recommendedPollIntervalMs: z.number().int().nonnegative()
      })
      .strict()
  )

  const operationErrorSchema = registry.register(
    "OperationErrorResponseV3",
    z
      .object({
        code: z.string(),
        message: z.string(),
        errorClass: z.string(),
        recoverable: z.boolean(),
        nextAction: z.enum(["refresh_operations", "fetch_operation_detail", "ask_user_for_missing_fields", "stop"]),
        currentSchemaSetHash: z.string().optional(),
        missingFields: z.array(z.string()).optional(),
        details: z.unknown().optional()
      })
      .strict()
  )

  const healthSchema = registry.register(
    "HealthResponse",
    z
      .object({
        ok: z.boolean(),
        service: z.string()
      })
      .strict()
  )

  for (const { schemaId, schema } of listContractSchemas()) {
    registry.register(componentName(schemaId), schema)
  }

  const operationPollSchema = registry.register("OperationPollResponseV3", ProxyPollResponseV2Schema)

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
            schema: healthSchema
          }
        }
      }
    }
  })

  registry.registerPath({
    method: "get",
    path: "/v3/operations",
    summary: "List token-allowed operations and schema set hash",
    operationId: "listOperationsV3",
    responses: {
      200: {
        description: "Operations catalog",
        content: {
          "application/json": {
            schema: operationsListSchema
          }
        }
      }
    }
  })

  registry.registerPath({
    method: "get",
    path: "/v3/operations/{operationKey}",
    summary: "Fetch typed input and response schema for one operation",
    operationId: "getOperationDetailV3",
    request: {
      params: z.object({ operationKey: z.string() }).strict()
    },
    responses: {
      200: {
        description: "Operation detail",
        content: {
          "application/json": {
            schema: operationDetailSchema
          }
        }
      },
      404: {
        description: "Operation unavailable for token",
        content: {
          "application/json": {
            schema: operationErrorSchema
          }
        }
      }
    }
  })

  for (const contract of ENDPOINT_CONTRACTS) {
    const operationSubmitRequestSchema = registry.register(
      submitRequestSchemaName(contract.key),
      z
        .object({
          input: contract.operationArgsSchema.describe(
            `Typed semantic input for ${contract.key}. Fetch GET /v3/operations/${contract.key} for schema details.`
          ),
          threadId: z.string().min(1).optional(),
          threadType: z.string().min(1).optional(),
          clientSchemaSetHash: z.string().min(1).optional()
        })
        .strict()
    )

    registry.registerPath({
      method: "post",
      path: submitPathForOperationKey(contract.key),
      summary: `Submit semantic operation request for ${contract.key}`,
      operationId: submitOperationId(contract.key),
      request: {
        body: {
          description: `Submit typed semantic input for ${contract.key}.`,
          content: {
            "application/json": {
              schema: operationSubmitRequestSchema
            }
          }
        }
      },
      responses: {
        200: {
          description: "Accepted",
          content: {
            "application/json": {
              schema: operationSubmitResponseSchema
            }
          }
        },
        400: {
          description: "Validation or argument errors",
          content: {
            "application/json": {
              schema: operationErrorSchema
            }
          }
        },
        409: {
          description: "Schema set mismatch (refresh operations and retry)",
          content: {
            "application/json": {
              schema: operationErrorSchema
            }
          }
        }
      }
    })
  }

  registry.registerPath({
    method: "get",
    path: "/v3/operation-requests/{requestId}",
    summary: "Poll submitted operation request",
    operationId: "pollOperationRequestV3",
    request: {
      params: z.object({ requestId: z.string() }).strict()
    },
    responses: {
      200: {
        description: "Poll result",
        content: {
          "application/json": {
            schema: operationPollSchema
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
      version: "v3",
      description: "Canonical v3 semantic operation contracts for Snip"
    },
    servers: [{ url: "https://api.getsnip.app" }]
  }) as unknown as Record<string, unknown>

  assertOperationSubmitPaths(document)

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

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

function operationKeySchema() {
  const keys = ENDPOINT_CONTRACTS.map((contract) => contract.key).sort()
  if (keys.length < 1) {
    throw new Error("At least one operation contract is required")
  }

  if (keys.length === 1) {
    return z.literal(keys[0]!)
  }

  const first = keys[0]!
  const rest = keys.slice(1)
  return z.enum([first, ...rest] as [string, ...string[]])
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
        endpointSlug: z.string(),
        method: z.string(),
        pathPattern: z.string(),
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
            method: z.string(),
            pathPattern: z.string()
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
          "PENDING",
          "SUCCESS",
          "USER_DECLINED",
          "NO_PERMISSION",
          "BLOCKED",
          "RATE_LIMITED",
          "EXPIRED",
          "UPSTREAM_ERROR",
          "TIMEOUT"
        ]),
        pollTimeoutSeconds: z.number().int().nonnegative(),
        recommendedPollIntervalSeconds: z.number().int().nonnegative()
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

  const operationRequestVariants = ENDPOINT_CONTRACTS.map((contract) =>
    z
      .object({
        operationKey: z.literal(contract.key),
        input: contract.operationArgsSchema,
        threadId: z.string().min(1).optional(),
        threadType: z.string().min(1).optional(),
        clientSchemaSetHash: z.string().min(1).optional()
      })
      .strict()
  )

  if (operationRequestVariants.length < 1) {
    throw new Error("At least one operation variant is required for typed variant schema")
  }

  const operationInputSchema =
    ENDPOINT_CONTRACTS.length === 1
      ? ENDPOINT_CONTRACTS[0]!.operationArgsSchema
      : z.union([
          ENDPOINT_CONTRACTS[0]!.operationArgsSchema,
          ENDPOINT_CONTRACTS[1]!.operationArgsSchema,
          ...ENDPOINT_CONTRACTS.slice(2).map((contract) => contract.operationArgsSchema)
        ])

  const operationSubmitRequestSchemaDefinition = z
    .object({
      operationKey: operationKeySchema().describe("Use a value from GET /v3/operations"),
      input: operationInputSchema.describe(
        "Semantic input for the selected operationKey. Fetch GET /v3/operations/{operationKey} for operation-specific required fields."
      ),
      threadId: z.string().min(1).optional(),
      threadType: z.string().min(1).optional(),
      clientSchemaSetHash: z.string().min(1).optional()
    })
    .strict()
  const operationSubmitRequestSchema = registry.register(
    "OperationSubmitRequestV3",
    operationSubmitRequestSchemaDefinition
  )
  const operationSubmitTypedVariantsSchema = registry.register(
    "OperationSubmitTypedVariantsV3",
    operationRequestVariants.length === 1
      ? operationRequestVariants[0]!
      : z.union([
          operationRequestVariants[0]!,
          operationRequestVariants[1]!,
          ...operationRequestVariants.slice(2)
        ])
  )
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

  registry.registerPath({
    method: "post",
    path: "/v3/operation-requests",
    summary: "Submit a semantic operation request (v3)",
    operationId: "submitOperationRequestV3",
    request: {
      body: {
        description:
          "Submit an operationKey and typed semantic input. The server maps input to provider path/query/body transport.",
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
    servers: [{ url: "https://api.snip.app" }]
  }) as unknown as Record<string, unknown>

  // zod-to-openapi emits `anyOf` for unions. Keep submit endpoint import-safe
  // as a plain object schema, and expose typed variants as discriminated oneOf.
  const components = document["components"]
  if (components && typeof components === "object") {
    const schemas = (components as Record<string, unknown>)["schemas"]
    if (schemas && typeof schemas === "object") {
      const submitSchema = (schemas as Record<string, unknown>)["OperationSubmitTypedVariantsV3"]
      if (submitSchema && typeof submitSchema === "object") {
        const submitSchemaRecord = submitSchema as Record<string, unknown>
        const anyOf = submitSchemaRecord["anyOf"]
        if (Array.isArray(anyOf)) {
          submitSchemaRecord["oneOf"] = anyOf
          delete submitSchemaRecord["anyOf"]
          submitSchemaRecord["discriminator"] = {
            propertyName: "operationKey"
          }
        }
      }

      const baseSubmitSchema = (schemas as Record<string, unknown>)["OperationSubmitRequestV3"]
      if (baseSubmitSchema && typeof baseSubmitSchema === "object") {
        const baseSubmitSchemaRecord = baseSubmitSchema as Record<string, unknown>
        ;(baseSubmitSchemaRecord)["x-snip-typedVariantsRef"] =
          "#/components/schemas/OperationSubmitTypedVariantsV3"

        const properties = baseSubmitSchemaRecord["properties"]
        if (properties && typeof properties === "object") {
          const inputSchema = (properties as Record<string, unknown>)["input"]
          if (inputSchema && typeof inputSchema === "object") {
            const inputSchemaRecord = inputSchema as Record<string, unknown>
            const anyOf = inputSchemaRecord["anyOf"]
            if (Array.isArray(anyOf)) {
              inputSchemaRecord["oneOf"] = anyOf
              delete inputSchemaRecord["anyOf"]
            }
          }
        }
      }
    }
  }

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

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
import { ENDPOINT_CONTRACTS, listContractSchemas } from "../registry/endpointContracts.js"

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

  for (const { schemaId, schema } of listContractSchemas()) {
    registry.register(componentName(schemaId), schema)
  }

  registry.registerPath({
    method: "post",
    path: "/v2/proxy-requests",
    summary: "Submit a proxied API call (v2)",
    request: {
      body: {
        content: {
          "application/json": {
            schema: submitRequestSchema,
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

  const generator = new OpenApiGeneratorV3(registry.definitions)
  const document = generator.generateDocument({
    openapi: "3.0.3",
    info: {
      title: "Snip API Contracts",
      version: "v2",
      description: "Canonical v2 contracts for Snip proxy requests",
    },
    servers: [{ url: "https://api.snip.app" }],
  }) as unknown as Record<string, unknown>

  document["x-snip-endpoint-contracts"] = ENDPOINT_CONTRACTS.map((contract) => ({
    key: contract.key,
    apiSlug: contract.apiSlug,
    endpointSlug: contract.endpointSlug,
    method: contract.httpMethod,
    pathPattern: contract.pathPattern,
    requestBodySchemaId: contract.requestBodySchemaId,
    querySchemaId: contract.querySchemaId,
    pathParamsSchemaId: contract.pathParamsSchemaId,
    responseSchemaId: contract.responseSchemaId,
  }))

  await fs.mkdir(path.dirname(outputPath), { recursive: true })
  await fs.writeFile(outputPath, `${JSON.stringify(document, null, 2)}\n`, "utf8")
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})

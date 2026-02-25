import { z, type ZodTypeAny } from "zod"
import { endpointKey, schemaId } from "./schemaIds.js"
import type { EndpointContract, EndpointContractMetadata } from "./types.js"

type DerivedEndpointFields =
  | "key"
  | "requestBodySchemaId"
  | "querySchemaId"
  | "responseSchemaId"
  | "pathParamsSchemaId"
  | "operationArgsSchemaId"
  | "argBindings"

export type EndpointContractDefinition = Omit<EndpointContractMetadata, DerivedEndpointFields> & {
  requestBodySchema?: ZodTypeAny
  querySchema?: ZodTypeAny
  responseSchema: ZodTypeAny
  pathParamsSchema?: ZodTypeAny
}

function objectShape(schema: ZodTypeAny | null): Record<string, ZodTypeAny> {
  if (!schema) {
    return {}
  }

  if (schema instanceof z.ZodObject) {
    return schema.shape
  }

  return {}
}

function mergeOperationArgs(definition: {
  pathParamsSchema: ZodTypeAny | null
  querySchema: ZodTypeAny | null
  requestBodySchema: ZodTypeAny | null
}): {
  schema: ZodTypeAny
  bindings: Record<string, { in: "path" | "query" | "body"; targetKey: string }>
} {
  // Build a single semantic args schema that the model can fill without
  // worrying about transport placement. The server maps each arg back to
  // path/query/body using `bindings`.
  const mergedShape: Record<string, ZodTypeAny> = {}
  const bindings: Record<string, { in: "path" | "query" | "body"; targetKey: string }> = {}

  const pathShape = objectShape(definition.pathParamsSchema)
  const queryShape = objectShape(definition.querySchema)
  const bodyShape = objectShape(definition.requestBodySchema)

  for (const [field, schema] of Object.entries(pathShape)) {
    mergedShape[field] = schema
    bindings[field] = { in: "path", targetKey: field }
  }

  for (const [field, schema] of Object.entries(queryShape)) {
    if (!(field in mergedShape)) {
      mergedShape[field] = schema
      bindings[field] = { in: "query", targetKey: field }
    }
  }

  for (const [field, schema] of Object.entries(bodyShape)) {
    if (!(field in mergedShape)) {
      mergedShape[field] = schema
      bindings[field] = { in: "body", targetKey: field }
    }
  }

  return {
    schema: z.object(mergedShape).strict(),
    bindings
  }
}

export function defineEndpoint(definition: EndpointContractDefinition): EndpointContract {
  const identity = {
    apiSlug: definition.apiSlug,
    operationSlug: definition.operationSlug
  }

  const requestBodySchema = definition.requestBodySchema ?? null
  const querySchema = definition.querySchema ?? null
  const pathParamsSchema = definition.pathParamsSchema ?? null
  const operationArgs = mergeOperationArgs({
    pathParamsSchema,
    querySchema,
    requestBodySchema
  })

  return {
    ...definition,
    key: endpointKey(identity),
    requestBodySchemaId: requestBodySchema ? schemaId(identity, "body") : null,
    querySchemaId: querySchema ? schemaId(identity, "query") : null,
    responseSchemaId: schemaId(identity, "response"),
    pathParamsSchemaId: pathParamsSchema ? schemaId(identity, "path") : null,
    operationArgsSchemaId: schemaId(identity, "args"),
    argBindings: operationArgs.bindings,
    requestBodySchema,
    querySchema,
    pathParamsSchema,
    operationArgsSchema: operationArgs.schema
  }
}

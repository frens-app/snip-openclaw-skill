import type { ZodTypeAny } from "zod"
import { endpointKey, schemaId } from "./schemaIds.js"
import type { EndpointContract, EndpointContractMetadata } from "./types.js"

type DerivedEndpointFields =
  | "key"
  | "requestBodySchemaId"
  | "querySchemaId"
  | "responseSchemaId"
  | "pathParamsSchemaId"

export type EndpointContractDefinition = Omit<EndpointContractMetadata, DerivedEndpointFields> & {
  requestBodySchema?: ZodTypeAny
  querySchema?: ZodTypeAny
  responseSchema: ZodTypeAny
  pathParamsSchema?: ZodTypeAny
}

export function defineEndpoint(definition: EndpointContractDefinition): EndpointContract {
  const identity = {
    apiSlug: definition.apiSlug,
    endpointSlug: definition.endpointSlug
  }

  const requestBodySchema = definition.requestBodySchema ?? null
  const querySchema = definition.querySchema ?? null
  const pathParamsSchema = definition.pathParamsSchema ?? null

  return {
    ...definition,
    key: endpointKey(identity),
    requestBodySchemaId: requestBodySchema ? schemaId(identity, "body") : null,
    querySchemaId: querySchema ? schemaId(identity, "query") : null,
    responseSchemaId: schemaId(identity, "response"),
    pathParamsSchemaId: pathParamsSchema ? schemaId(identity, "path") : null,
    requestBodySchema,
    querySchema,
    pathParamsSchema,
  }
}

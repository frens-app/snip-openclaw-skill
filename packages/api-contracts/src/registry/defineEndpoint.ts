import type { ZodTypeAny } from "zod"
import { endpointKey, schemaId } from "./schemaIds.js"
import type { EndpointMetadataDefinition } from "./defineEndpointMetadata.js"
import type { EndpointContract, EndpointContractMetadata } from "./types.js"

type DerivedEndpointFields =
  | "key"
  | "requestBodySchemaId"
  | "querySchemaId"
  | "responseSchemaId"
  | "pathParamsSchemaId"

export type EndpointContractDefinition = Omit<EndpointContractMetadata, DerivedEndpointFields> & {
  hasRequestBody?: EndpointMetadataDefinition["hasRequestBody"]
  hasQuery?: EndpointMetadataDefinition["hasQuery"]
  hasPathParams?: EndpointMetadataDefinition["hasPathParams"]
  requestBodySchema?: ZodTypeAny
  querySchema?: ZodTypeAny
  responseSchema: ZodTypeAny
  pathParamsSchema?: ZodTypeAny
}

export function defineEndpoint(definition: EndpointContractDefinition): EndpointContract {
  const {
    apiSlug,
    apiName,
    endpointSlug,
    httpMethod,
    pathPattern,
    description,
    operationType,
    defaultApprovalMode,
    validApprovalModes,
    executionLocation,
    authorityMode,
    responseSchema
  } = definition

  const identity = {
    apiSlug,
    endpointSlug
  }

  const requestBodySchema = definition.requestBodySchema ?? null
  const querySchema = definition.querySchema ?? null
  const pathParamsSchema = definition.pathParamsSchema ?? null

  const expectedHasRequestBody = definition.hasRequestBody === true
  const expectedHasQuery = definition.hasQuery === true
  const expectedHasPathParams = definition.hasPathParams === true

  const actualHasRequestBody = requestBodySchema !== null
  const actualHasQuery = querySchema !== null
  const actualHasPathParams = pathParamsSchema !== null

  if (expectedHasRequestBody !== actualHasRequestBody) {
    throw new Error(
      `[api-contracts] ${apiSlug}:${endpointSlug} hasRequestBody=${expectedHasRequestBody} but requestBodySchema is ${actualHasRequestBody ? "present" : "missing"}`
    )
  }

  if (expectedHasQuery !== actualHasQuery) {
    throw new Error(
      `[api-contracts] ${apiSlug}:${endpointSlug} hasQuery=${expectedHasQuery} but querySchema is ${actualHasQuery ? "present" : "missing"}`
    )
  }

  if (expectedHasPathParams !== actualHasPathParams) {
    throw new Error(
      `[api-contracts] ${apiSlug}:${endpointSlug} hasPathParams=${expectedHasPathParams} but pathParamsSchema is ${actualHasPathParams ? "present" : "missing"}`
    )
  }

  return {
    apiSlug,
    apiName,
    endpointSlug,
    httpMethod,
    pathPattern,
    description,
    operationType,
    defaultApprovalMode,
    validApprovalModes,
    executionLocation,
    authorityMode,
    key: endpointKey(identity),
    requestBodySchemaId: requestBodySchema ? schemaId(identity, "body") : null,
    querySchemaId: querySchema ? schemaId(identity, "query") : null,
    responseSchemaId: schemaId(identity, "response"),
    pathParamsSchemaId: pathParamsSchema ? schemaId(identity, "path") : null,
    requestBodySchema,
    querySchema,
    responseSchema,
    pathParamsSchema,
  }
}

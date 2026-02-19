import { endpointKey, schemaId } from "./schemaIds.js"
import type { EndpointContractMetadata } from "./types.js"

type DerivedEndpointFields =
  | "key"
  | "requestBodySchemaId"
  | "querySchemaId"
  | "responseSchemaId"
  | "pathParamsSchemaId"

export type EndpointMetadataDefinition = Omit<EndpointContractMetadata, DerivedEndpointFields> & {
  hasRequestBody?: boolean
  hasQuery?: boolean
  hasPathParams?: boolean
}

export function defineEndpointMetadata(definition: EndpointMetadataDefinition): EndpointContractMetadata {
  const identity = {
    apiSlug: definition.apiSlug,
    endpointSlug: definition.endpointSlug,
  }

  return {
    key: endpointKey(identity),
    apiSlug: definition.apiSlug,
    apiName: definition.apiName,
    endpointSlug: definition.endpointSlug,
    httpMethod: definition.httpMethod,
    pathPattern: definition.pathPattern,
    description: definition.description,
    operationType: definition.operationType,
    defaultApprovalMode: definition.defaultApprovalMode,
    validApprovalModes: definition.validApprovalModes,
    executionLocation: definition.executionLocation,
    authorityMode: definition.authorityMode,
    requestBodySchemaId: definition.hasRequestBody ? schemaId(identity, "body") : null,
    querySchemaId: definition.hasQuery ? schemaId(identity, "query") : null,
    responseSchemaId: schemaId(identity, "response"),
    pathParamsSchemaId: definition.hasPathParams ? schemaId(identity, "path") : null,
  }
}

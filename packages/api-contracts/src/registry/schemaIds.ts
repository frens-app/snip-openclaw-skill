import type { EndpointContractMetadata } from "./types.js"

type EndpointIdentity = Pick<EndpointContractMetadata, "apiSlug" | "operationSlug">

export type EndpointSchemaPart = "body" | "query" | "response" | "path" | "args"

export function endpointKey(identity: EndpointIdentity): string {
  return `${identity.apiSlug}:${identity.operationSlug}`
}

export function schemaId(identity: EndpointIdentity, part: EndpointSchemaPart): string {
  return `${identity.apiSlug}.${identity.operationSlug}.${part}`
}

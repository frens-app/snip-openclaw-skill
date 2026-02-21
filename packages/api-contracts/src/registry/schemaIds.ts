import type { EndpointContractMetadata } from "./types.js"

type EndpointIdentity = Pick<EndpointContractMetadata, "apiSlug" | "endpointSlug">

export type EndpointSchemaPart = "body" | "query" | "response" | "path" | "args"

export function endpointKey(identity: EndpointIdentity): string {
  return `${identity.apiSlug}:${identity.endpointSlug}`
}

export function schemaId(identity: EndpointIdentity, part: EndpointSchemaPart): string {
  return `${identity.apiSlug}.${identity.endpointSlug}.${part}`
}

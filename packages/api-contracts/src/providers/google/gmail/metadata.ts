import { defineEndpointMetadata, type EndpointMetadataDefinition } from "../../../registry/defineEndpointMetadata.js"
import type { EndpointContractMetadata } from "../../../registry/types.js"

export const messagesListMetadataDefinition = {
  apiSlug: "google-gmail",
  apiName: "Google Gmail",
  endpointSlug: "messages.list",
  httpMethod: "GET",
  pathPattern: "/gmail/v1/users/{userId}/messages",
  description: "List Gmail messages for a user",
  operationType: "READ",
  defaultApprovalMode: "AUTO",
  validApprovalModes: ["AUTO", "MANUAL", "BLOCK"],
  executionLocation: "SERVER_PROVIDER",
  authorityMode: "OAUTH2",
  hasQuery: true,
  hasPathParams: true
} as const satisfies EndpointMetadataDefinition

export const messagesGetMetadataDefinition = {
  apiSlug: "google-gmail",
  apiName: "Google Gmail",
  endpointSlug: "messages.get",
  httpMethod: "GET",
  pathPattern: "/gmail/v1/users/{userId}/messages/{messageId}",
  description: "Fetch a Gmail message",
  operationType: "READ",
  defaultApprovalMode: "AUTO",
  validApprovalModes: ["AUTO", "MANUAL", "BLOCK"],
  executionLocation: "SERVER_PROVIDER",
  authorityMode: "OAUTH2",
  hasPathParams: true
} as const satisfies EndpointMetadataDefinition

export const messagesSendMetadataDefinition = {
  apiSlug: "google-gmail",
  apiName: "Google Gmail",
  endpointSlug: "messages.send",
  httpMethod: "POST",
  pathPattern: "/gmail/v1/users/{userId}/messages/send",
  description: "Send an email message via Gmail",
  operationType: "WRITE",
  defaultApprovalMode: "MANUAL",
  validApprovalModes: ["MANUAL", "BLOCK"],
  executionLocation: "SERVER_PROVIDER",
  authorityMode: "OAUTH2",
  hasRequestBody: true,
  hasPathParams: true
} as const satisfies EndpointMetadataDefinition

export const messagesTrashMetadataDefinition = {
  apiSlug: "google-gmail",
  apiName: "Google Gmail",
  endpointSlug: "messages.trash",
  httpMethod: "POST",
  pathPattern: "/gmail/v1/users/{userId}/messages/{messageId}/trash",
  description: "Move an email message to trash",
  operationType: "DELETE",
  defaultApprovalMode: "MANUAL",
  validApprovalModes: ["MANUAL", "BLOCK"],
  executionLocation: "SERVER_PROVIDER",
  authorityMode: "OAUTH2",
  hasPathParams: true
} as const satisfies EndpointMetadataDefinition

export const googleGmailEndpointMetadataDefinitions: EndpointMetadataDefinition[] = [
  messagesListMetadataDefinition,
  messagesGetMetadataDefinition,
  messagesSendMetadataDefinition,
  messagesTrashMetadataDefinition
]

export const googleGmailEndpointMetadata: EndpointContractMetadata[] = googleGmailEndpointMetadataDefinitions.map(
  defineEndpointMetadata
)

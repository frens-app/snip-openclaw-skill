import { defineEndpointMetadata, type EndpointMetadataDefinition } from "../../../registry/defineEndpointMetadata.js"
import type { EndpointContractMetadata } from "../../../registry/types.js"

export const reminderListsListMetadataDefinition = {
  apiSlug: "apple-reminders",
  apiName: "Apple Reminders",
  endpointSlug: "lists.list",
  httpMethod: "GET",
  pathPattern: "/reminders/lists",
  description: "List reminder lists available on device",
  operationType: "READ",
  defaultApprovalMode: "MANUAL",
  validApprovalModes: ["MANUAL", "BLOCK"],
  executionLocation: "IOS_DEVICE",
  authorityMode: "DEVICE_PERMISSION"
} as const satisfies EndpointMetadataDefinition

export const remindersListMetadataDefinition = {
  apiSlug: "apple-reminders",
  apiName: "Apple Reminders",
  endpointSlug: "reminders.list",
  httpMethod: "GET",
  pathPattern: "/reminders",
  description: "List reminders on device",
  operationType: "READ",
  defaultApprovalMode: "MANUAL",
  validApprovalModes: ["MANUAL", "BLOCK"],
  executionLocation: "IOS_DEVICE",
  authorityMode: "DEVICE_PERMISSION",
  hasQuery: true
} as const satisfies EndpointMetadataDefinition

export const remindersGetMetadataDefinition = {
  apiSlug: "apple-reminders",
  apiName: "Apple Reminders",
  endpointSlug: "reminders.get",
  httpMethod: "GET",
  pathPattern: "/reminders/{reminderId}",
  description: "Fetch a reminder by id",
  operationType: "READ",
  defaultApprovalMode: "MANUAL",
  validApprovalModes: ["MANUAL", "BLOCK"],
  executionLocation: "IOS_DEVICE",
  authorityMode: "DEVICE_PERMISSION",
  hasPathParams: true
} as const satisfies EndpointMetadataDefinition

export const remindersCreateMetadataDefinition = {
  apiSlug: "apple-reminders",
  apiName: "Apple Reminders",
  endpointSlug: "reminders.create",
  httpMethod: "POST",
  pathPattern: "/reminders",
  description: "Create a reminder",
  operationType: "WRITE",
  defaultApprovalMode: "MANUAL",
  validApprovalModes: ["MANUAL", "BLOCK"],
  executionLocation: "IOS_DEVICE",
  authorityMode: "DEVICE_PERMISSION",
  hasRequestBody: true
} as const satisfies EndpointMetadataDefinition

export const remindersUpdateMetadataDefinition = {
  apiSlug: "apple-reminders",
  apiName: "Apple Reminders",
  endpointSlug: "reminders.update",
  httpMethod: "PATCH",
  pathPattern: "/reminders/{reminderId}",
  description: "Update a reminder",
  operationType: "UPDATE",
  defaultApprovalMode: "MANUAL",
  validApprovalModes: ["MANUAL", "BLOCK"],
  executionLocation: "IOS_DEVICE",
  authorityMode: "DEVICE_PERMISSION",
  hasRequestBody: true,
  hasPathParams: true
} as const satisfies EndpointMetadataDefinition

export const remindersCompleteMetadataDefinition = {
  apiSlug: "apple-reminders",
  apiName: "Apple Reminders",
  endpointSlug: "reminders.complete",
  httpMethod: "POST",
  pathPattern: "/reminders/{reminderId}/complete",
  description: "Mark a reminder complete or incomplete",
  operationType: "UPDATE",
  defaultApprovalMode: "MANUAL",
  validApprovalModes: ["MANUAL", "BLOCK"],
  executionLocation: "IOS_DEVICE",
  authorityMode: "DEVICE_PERMISSION",
  hasRequestBody: true,
  hasPathParams: true
} as const satisfies EndpointMetadataDefinition

export const remindersDeleteMetadataDefinition = {
  apiSlug: "apple-reminders",
  apiName: "Apple Reminders",
  endpointSlug: "reminders.delete",
  httpMethod: "DELETE",
  pathPattern: "/reminders/{reminderId}",
  description: "Delete a reminder",
  operationType: "DELETE",
  defaultApprovalMode: "MANUAL",
  validApprovalModes: ["MANUAL", "BLOCK"],
  executionLocation: "IOS_DEVICE",
  authorityMode: "DEVICE_PERMISSION",
  hasPathParams: true
} as const satisfies EndpointMetadataDefinition

export const appleRemindersEndpointMetadataDefinitions: EndpointMetadataDefinition[] = [
  reminderListsListMetadataDefinition,
  remindersListMetadataDefinition,
  remindersGetMetadataDefinition,
  remindersCreateMetadataDefinition,
  remindersUpdateMetadataDefinition,
  remindersCompleteMetadataDefinition,
  remindersDeleteMetadataDefinition
]

export const appleRemindersEndpointMetadata: EndpointContractMetadata[] =
  appleRemindersEndpointMetadataDefinitions.map(defineEndpointMetadata)

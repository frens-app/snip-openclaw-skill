import { defineEndpointMetadata, type EndpointMetadataDefinition } from "../../../registry/defineEndpointMetadata.js"
import type { EndpointContractMetadata } from "../../../registry/types.js"

export const eventsListMetadataDefinition = {
  apiSlug: "google-calendar",
  apiName: "Google Calendar",
  endpointSlug: "events.list",
  httpMethod: "GET",
  pathPattern: "/calendar/v3/calendars/{calendarId}/events",
  description: "List calendar events",
  operationType: "READ",
  defaultApprovalMode: "AUTO",
  validApprovalModes: ["AUTO", "MANUAL", "BLOCK"],
  executionLocation: "SERVER_PROVIDER",
  authorityMode: "OAUTH2",
  hasQuery: true,
  hasPathParams: true
} as const satisfies EndpointMetadataDefinition

export const eventsGetMetadataDefinition = {
  apiSlug: "google-calendar",
  apiName: "Google Calendar",
  endpointSlug: "events.get",
  httpMethod: "GET",
  pathPattern: "/calendar/v3/calendars/{calendarId}/events/{eventId}",
  description: "Get a calendar event",
  operationType: "READ",
  defaultApprovalMode: "AUTO",
  validApprovalModes: ["AUTO", "MANUAL", "BLOCK"],
  executionLocation: "SERVER_PROVIDER",
  authorityMode: "OAUTH2",
  hasPathParams: true
} as const satisfies EndpointMetadataDefinition

export const eventsInsertMetadataDefinition = {
  apiSlug: "google-calendar",
  apiName: "Google Calendar",
  endpointSlug: "events.insert",
  httpMethod: "POST",
  pathPattern: "/calendar/v3/calendars/{calendarId}/events",
  description: "Create a calendar event",
  operationType: "WRITE",
  defaultApprovalMode: "MANUAL",
  validApprovalModes: ["MANUAL", "BLOCK"],
  executionLocation: "SERVER_PROVIDER",
  authorityMode: "OAUTH2",
  hasRequestBody: true,
  hasQuery: true,
  hasPathParams: true
} as const satisfies EndpointMetadataDefinition

export const eventsUpdateMetadataDefinition = {
  apiSlug: "google-calendar",
  apiName: "Google Calendar",
  endpointSlug: "events.update",
  httpMethod: "PUT",
  pathPattern: "/calendar/v3/calendars/{calendarId}/events/{eventId}",
  description: "Update a calendar event",
  operationType: "UPDATE",
  defaultApprovalMode: "MANUAL",
  validApprovalModes: ["MANUAL", "BLOCK"],
  executionLocation: "SERVER_PROVIDER",
  authorityMode: "OAUTH2",
  hasRequestBody: true,
  hasQuery: true,
  hasPathParams: true
} as const satisfies EndpointMetadataDefinition

export const eventsDeleteMetadataDefinition = {
  apiSlug: "google-calendar",
  apiName: "Google Calendar",
  endpointSlug: "events.delete",
  httpMethod: "DELETE",
  pathPattern: "/calendar/v3/calendars/{calendarId}/events/{eventId}",
  description: "Delete a calendar event",
  operationType: "DELETE",
  defaultApprovalMode: "MANUAL",
  validApprovalModes: ["MANUAL", "BLOCK"],
  executionLocation: "SERVER_PROVIDER",
  authorityMode: "OAUTH2",
  hasPathParams: true
} as const satisfies EndpointMetadataDefinition

export const googleCalendarEndpointMetadataDefinitions: EndpointMetadataDefinition[] = [
  eventsListMetadataDefinition,
  eventsGetMetadataDefinition,
  eventsInsertMetadataDefinition,
  eventsUpdateMetadataDefinition,
  eventsDeleteMetadataDefinition
]

export const googleCalendarEndpointMetadata: EndpointContractMetadata[] =
  googleCalendarEndpointMetadataDefinitions.map(defineEndpointMetadata)

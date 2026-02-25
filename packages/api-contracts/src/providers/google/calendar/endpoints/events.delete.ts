import { z } from "zod"
import { defineEndpoint } from "../../../../registry/defineEndpoint.js"

const pathParamsSchema = z
  .object({
    calendarId: z.string().min(1),
    eventId: z.string().min(1)
  })
  .strict()

const responseSchema = z.object({}).passthrough()

export const eventsDeleteContract = defineEndpoint({
  apiSlug: "google-calendar",
  apiName: "Google Calendar",
  operationSlug: "events.delete",
  httpMethod: "DELETE",
  pathPattern: "/calendar/v3/calendars/{calendarId}/events/{eventId}",
  description: "Delete a calendar event",
  operationType: "DELETE",
  defaultApprovalMode: "MANUAL",
  validApprovalModes: ["MANUAL", "BLOCK"],
  executionLocation: "SERVER_PROVIDER",
  authorityMode: "OAUTH2",
  responseSchema,
  pathParamsSchema
})

import { z } from "zod"
import { GoogleCalendarEventSchema } from "../types/event.js"
import { defineEndpoint } from "../../../../registry/defineEndpoint.js"

const pathParamsSchema = z
  .object({
    calendarId: z.string().min(1),
    eventId: z.string().min(1)
  })
  .strict()

const responseSchema = GoogleCalendarEventSchema

export const eventsGetContract = defineEndpoint({
  apiSlug: "google-calendar",
  apiName: "Google Calendar",
  operationSlug: "events.get",
  httpMethod: "GET",
  pathPattern: "/calendar/v3/calendars/{calendarId}/events/{eventId}",
  description: "Get a calendar event",
  operationType: "READ",
  defaultApprovalMode: "AUTO",
  validApprovalModes: ["AUTO", "MANUAL", "BLOCK"],
  executionLocation: "SERVER_PROVIDER",
  authorityMode: "OAUTH2",
  responseSchema,
  pathParamsSchema
})

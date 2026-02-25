import { z } from "zod"
import {
  GoogleCalendarEventDateTimeInputSchema,
  GoogleCalendarEventSchema
} from "../types/event.js"
import { defineEndpoint } from "../../../../registry/defineEndpoint.js"

const pathParamsSchema = z
  .object({
    calendarId: z.string().min(1),
    eventId: z.string().min(1)
  })
  .strict()

const querySchema = z
  .object({
    sendUpdates: z.enum(["all", "externalOnly", "none"]).optional()
  })
  .strict()

const requestBodySchema = z
  .object({
    summary: z.string().optional(),
    description: z.string().optional(),
    location: z.string().optional(),
    start: GoogleCalendarEventDateTimeInputSchema.optional(),
    end: GoogleCalendarEventDateTimeInputSchema.optional()
  })
  .strict()

const responseSchema = GoogleCalendarEventSchema

export const eventsUpdateContract = defineEndpoint({
  apiSlug: "google-calendar",
  apiName: "Google Calendar",
  operationSlug: "events.update",
  httpMethod: "PUT",
  pathPattern: "/calendar/v3/calendars/{calendarId}/events/{eventId}",
  description: "Update a calendar event",
  operationType: "UPDATE",
  defaultApprovalMode: "MANUAL",
  validApprovalModes: ["MANUAL", "BLOCK"],
  executionLocation: "SERVER_PROVIDER",
  authorityMode: "OAUTH2",
  requestBodySchema,
  querySchema,
  responseSchema,
  pathParamsSchema
})

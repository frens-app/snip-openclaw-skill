import { z } from "zod"
import {
  GoogleCalendarEventDateTimeInputSchema,
  GoogleCalendarEventSchema
} from "../types/event.js"
import { defineEndpoint } from "../../../../registry/defineEndpoint.js"

const pathParamsSchema = z
  .object({
    calendarId: z.string().min(1)
  })
  .strict()

const querySchema = z
  .object({
    sendUpdates: z.enum(["all", "externalOnly", "none"]).optional()
  })
  .strict()

const requestBodySchema = z
  .object({
    summary: z.string().min(1),
    description: z.string().optional(),
    location: z.string().optional(),
    start: GoogleCalendarEventDateTimeInputSchema,
    end: GoogleCalendarEventDateTimeInputSchema
  })
  .strict()

const responseSchema = GoogleCalendarEventSchema

export const eventsInsertContract = defineEndpoint({
  apiSlug: "google-calendar",
  apiName: "Google Calendar",
  operationSlug: "events.insert",
  httpMethod: "POST",
  pathPattern: "/calendar/v3/calendars/{calendarId}/events",
  description: "Create a calendar event",
  operationType: "WRITE",
  defaultApprovalMode: "MANUAL",
  validApprovalModes: ["MANUAL", "BLOCK"],
  executionLocation: "SERVER_PROVIDER",
  authorityMode: "OAUTH2",
  requestBodySchema,
  querySchema,
  responseSchema,
  pathParamsSchema
})

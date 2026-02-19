import { z } from "zod"
import { GoogleCalendarEventDateTimeSchema, GoogleCalendarEventSchema } from "../types/event.js"
import { defineEndpoint } from "../../../../registry/defineEndpoint.js"
import { eventsUpdateMetadataDefinition } from "../metadata.js"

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
    start: GoogleCalendarEventDateTimeSchema.optional(),
    end: GoogleCalendarEventDateTimeSchema.optional()
  })
  .strict()

const responseSchema = GoogleCalendarEventSchema

export const eventsUpdateContract = defineEndpoint({
  ...eventsUpdateMetadataDefinition,
  requestBodySchema,
  querySchema,
  responseSchema,
  pathParamsSchema
})

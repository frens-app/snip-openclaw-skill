import { z } from "zod"
import { GoogleCalendarEventDateTimeSchema, GoogleCalendarEventSchema } from "../types/event.js"
import { defineEndpoint } from "../../../../registry/defineEndpoint.js"
import { eventsInsertMetadataDefinition } from "../metadata.js"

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
    start: GoogleCalendarEventDateTimeSchema,
    end: GoogleCalendarEventDateTimeSchema
  })
  .strict()

const responseSchema = GoogleCalendarEventSchema

export const eventsInsertContract = defineEndpoint({
  ...eventsInsertMetadataDefinition,
  requestBodySchema,
  querySchema,
  responseSchema,
  pathParamsSchema
})

import { z } from "zod"
import { GoogleCalendarEventSchema } from "../types/event.js"
import { defineEndpoint } from "../../../../registry/defineEndpoint.js"
import { eventsGetMetadataDefinition } from "../metadata.js"

const pathParamsSchema = z
  .object({
    calendarId: z.string().min(1),
    eventId: z.string().min(1)
  })
  .strict()

const responseSchema = GoogleCalendarEventSchema

export const eventsGetContract = defineEndpoint({
  ...eventsGetMetadataDefinition,
  responseSchema,
  pathParamsSchema
})

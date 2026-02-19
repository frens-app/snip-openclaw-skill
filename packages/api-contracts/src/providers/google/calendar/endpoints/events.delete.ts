import { z } from "zod"
import { defineEndpoint } from "../../../../registry/defineEndpoint.js"
import { eventsDeleteMetadataDefinition } from "../metadata.js"

const pathParamsSchema = z
  .object({
    calendarId: z.string().min(1),
    eventId: z.string().min(1)
  })
  .strict()

const responseSchema = z.object({}).passthrough()

export const eventsDeleteContract = defineEndpoint({
  ...eventsDeleteMetadataDefinition,
  responseSchema,
  pathParamsSchema
})

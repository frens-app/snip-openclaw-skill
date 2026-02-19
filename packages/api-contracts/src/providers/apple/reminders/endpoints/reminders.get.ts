import { z } from "zod"
import { ReminderSchema } from "../types/reminder.js"
import { defineEndpoint } from "../../../../registry/defineEndpoint.js"
import { remindersGetMetadataDefinition } from "../metadata.js"

const pathParamsSchema = z
  .object({
    reminderId: z.string().min(1)
  })
  .strict()

const responseSchema = ReminderSchema

export const remindersGetContract = defineEndpoint({
  ...remindersGetMetadataDefinition,
  responseSchema,
  pathParamsSchema
})

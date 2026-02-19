import { z } from "zod"
import { ReminderSchema } from "../types/reminder.js"
import { defineEndpoint } from "../../../../registry/defineEndpoint.js"
import { remindersCompleteMetadataDefinition } from "../metadata.js"

const pathParamsSchema = z
  .object({
    reminderId: z.string().min(1)
  })
  .strict()

const requestBodySchema = z
  .object({
    isCompleted: z.boolean().default(true)
  })
  .strict()

const responseSchema = ReminderSchema

export const remindersCompleteContract = defineEndpoint({
  ...remindersCompleteMetadataDefinition,
  requestBodySchema,
  responseSchema,
  pathParamsSchema
})

import { z } from "zod"
import { ReminderSchema } from "../types/reminder.js"
import { defineEndpoint } from "../../../../registry/defineEndpoint.js"
import { remindersListMetadataDefinition } from "../metadata.js"

const querySchema = z
  .object({
    listId: z.string().optional(),
    includeCompleted: z.coerce.boolean().optional()
  })
  .strict()

const responseSchema = z
  .object({
    data: z.array(ReminderSchema)
  })
  .passthrough()

export const remindersListContract = defineEndpoint({
  ...remindersListMetadataDefinition,
  querySchema,
  responseSchema,
})

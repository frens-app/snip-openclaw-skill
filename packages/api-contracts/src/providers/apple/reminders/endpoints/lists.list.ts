import { z } from "zod"
import { ReminderListSchema } from "../types/reminder.js"
import { defineEndpoint } from "../../../../registry/defineEndpoint.js"
import { reminderListsListMetadataDefinition } from "../metadata.js"

const responseSchema = z
  .object({
    data: z.array(ReminderListSchema)
  })
  .passthrough()

export const reminderListsListContract = defineEndpoint({
  ...reminderListsListMetadataDefinition,
  responseSchema,
})

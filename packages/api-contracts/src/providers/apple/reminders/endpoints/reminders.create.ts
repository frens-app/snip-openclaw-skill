import { z } from "zod"
import { ReminderPrioritySchema } from "../../../../common/enums.js"
import { ReminderSchema } from "../types/reminder.js"
import { defineEndpoint } from "../../../../registry/defineEndpoint.js"
import { remindersCreateMetadataDefinition } from "../metadata.js"

const requestBodySchema = z
  .object({
    title: z.string().trim().min(1),
    notes: z.string().nullable().optional(),
    dueDate: z.string().datetime({ offset: true }).nullable().optional(),
    priority: ReminderPrioritySchema.optional(),
    listId: z.string().optional()
  })
  .strict()

const responseSchema = ReminderSchema

export const remindersCreateContract = defineEndpoint({
  ...remindersCreateMetadataDefinition,
  requestBodySchema,
  responseSchema,
})

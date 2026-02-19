import { z } from "zod"
import { ReminderPrioritySchema } from "../../../../common/enums.js"
import { ReminderSchema } from "../types/reminder.js"
import { defineEndpoint } from "../../../../registry/defineEndpoint.js"
import { remindersUpdateMetadataDefinition } from "../metadata.js"

const pathParamsSchema = z
  .object({
    reminderId: z.string().min(1)
  })
  .strict()

const requestBodySchema = z
  .object({
    title: z.string().trim().min(1).optional(),
    notes: z.string().nullable().optional(),
    dueDate: z.string().datetime({ offset: true }).nullable().optional(),
    isCompleted: z.boolean().optional(),
    priority: ReminderPrioritySchema.optional(),
    listId: z.string().optional()
  })
  .strict()

const responseSchema = ReminderSchema

export const remindersUpdateContract = defineEndpoint({
  ...remindersUpdateMetadataDefinition,
  requestBodySchema,
  responseSchema,
  pathParamsSchema
})

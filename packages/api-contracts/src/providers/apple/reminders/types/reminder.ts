import { z } from "zod"
import { ReminderPrioritySchema } from "../../../../common/enums.js"

export const ReminderListSchema = z
  .object({
    id: z.string(),
    title: z.string(),
    sourceTitle: z.string().nullable().optional(),
    colorHex: z.string().nullable().optional()
  })
  .passthrough()

export const ReminderSchema = z
  .object({
    id: z.string(),
    title: z.string(),
    notes: z.string().nullable(),
    isCompleted: z.boolean(),
    dueDate: z.string().nullable().optional(),
    priority: ReminderPrioritySchema.optional(),
    priorityRaw: z.string().nullable().optional(),
    listId: z.string().nullable().optional(),
    listTitle: z.string().nullable().optional()
  })
  .passthrough()

export type Reminder = z.infer<typeof ReminderSchema>
export type ReminderList = z.infer<typeof ReminderListSchema>

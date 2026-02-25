import { z } from "zod"
import { ReminderPrioritySchema } from "../../../../common/enums.js"
import { ReminderSchema } from "../types/reminder.js"
import { defineEndpoint } from "../../../../registry/defineEndpoint.js"

const OptionalReminderCreateDueDateSchema = z
  .union([
    z.string().datetime({ offset: true }),
    z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "must be YYYY-MM-DD when date-only")
  ])
  .nullable()
  .optional()

const requestBodySchema = z
  .object({
    title: z.string().trim().min(1),
    notes: z.string().nullable().optional(),
    dueDate: OptionalReminderCreateDueDateSchema.describe(
      "Optional. Omit for reminders with no due date/time. Accepts ISO datetime with timezone or date-only YYYY-MM-DD."
    ),
    priority: ReminderPrioritySchema.optional(),
    listId: z.string().optional()
  })
  .strict()

const responseSchema = ReminderSchema

export const remindersCreateContract = defineEndpoint({
  apiSlug: "apple-reminders",
  apiName: "Apple Reminders",
  operationSlug: "reminders.create",
  httpMethod: "POST",
  pathPattern: "/reminders",
  description: "Create a reminder. dueDate is optional and can be omitted to create reminders without a due date/time.",
  operationType: "WRITE",
  defaultApprovalMode: "MANUAL",
  validApprovalModes: ["AUTO", "MANUAL", "BLOCK"],
  executionLocation: "IOS_DEVICE",
  authorityMode: "DEVICE_PERMISSION",
  requestBodySchema,
  responseSchema,
})

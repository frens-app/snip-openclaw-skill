import { z } from "zod"
import { ReminderPrioritySchema } from "../../../../common/enums.js"
import { ReminderSchema } from "../types/reminder.js"
import { defineEndpoint } from "../../../../registry/defineEndpoint.js"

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
  apiSlug: "apple-reminders",
  apiName: "Apple Reminders",
  endpointSlug: "reminders.create",
  httpMethod: "POST",
  pathPattern: "/reminders",
  description: "Create a reminder",
  operationType: "WRITE",
  defaultApprovalMode: "MANUAL",
  validApprovalModes: ["MANUAL", "BLOCK"],
  executionLocation: "IOS_DEVICE",
  authorityMode: "DEVICE_PERMISSION",
  requestBodySchema,
  responseSchema,
})

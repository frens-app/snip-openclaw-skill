import { z } from "zod"
import { ReminderSchema } from "../types/reminder.js"
import { defineEndpoint } from "../../../../registry/defineEndpoint.js"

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
  apiSlug: "apple-reminders",
  apiName: "Apple Reminders",
  operationSlug: "reminders.list",
  httpMethod: "GET",
  pathPattern: "/reminders",
  description: "List reminders on device",
  operationType: "READ",
  defaultApprovalMode: "AUTO",
  validApprovalModes: ["AUTO", "MANUAL", "BLOCK"],
  executionLocation: "IOS_DEVICE",
  authorityMode: "DEVICE_PERMISSION",
  querySchema,
  responseSchema,
})

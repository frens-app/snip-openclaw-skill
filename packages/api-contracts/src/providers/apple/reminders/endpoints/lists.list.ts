import { z } from "zod"
import { ReminderListSchema } from "../types/reminder.js"
import { defineEndpoint } from "../../../../registry/defineEndpoint.js"

const responseSchema = z
  .object({
    data: z.array(ReminderListSchema)
  })
  .passthrough()

export const reminderListsListContract = defineEndpoint({
  apiSlug: "apple-reminders",
  apiName: "Apple Reminders",
  operationSlug: "lists.list",
  httpMethod: "GET",
  pathPattern: "/reminders/lists",
  description: "List reminder lists available on device",
  operationType: "READ",
  defaultApprovalMode: "AUTO",
  validApprovalModes: ["AUTO", "MANUAL", "BLOCK"],
  executionLocation: "IOS_DEVICE",
  authorityMode: "DEVICE_PERMISSION",
  responseSchema,
})

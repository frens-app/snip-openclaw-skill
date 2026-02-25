import { z } from "zod"
import { ReminderSchema } from "../types/reminder.js"
import { defineEndpoint } from "../../../../registry/defineEndpoint.js"

const pathParamsSchema = z
  .object({
    reminderId: z.string().min(1)
  })
  .strict()

const responseSchema = ReminderSchema

export const remindersGetContract = defineEndpoint({
  apiSlug: "apple-reminders",
  apiName: "Apple Reminders",
  operationSlug: "reminders.get",
  httpMethod: "GET",
  pathPattern: "/reminders/{reminderId}",
  description: "Fetch a reminder by id",
  operationType: "READ",
  defaultApprovalMode: "AUTO",
  validApprovalModes: ["AUTO", "MANUAL", "BLOCK"],
  executionLocation: "IOS_DEVICE",
  authorityMode: "DEVICE_PERMISSION",
  responseSchema,
  pathParamsSchema
})

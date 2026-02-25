import { z } from "zod"
import { ReminderSchema } from "../types/reminder.js"
import { defineEndpoint } from "../../../../registry/defineEndpoint.js"

const pathParamsSchema = z
  .object({
    reminderId: z.string().min(1)
  })
  .strict()

const requestBodySchema = z
  .object({
    isCompleted: z.boolean().default(true)
  })
  .strict()

const responseSchema = ReminderSchema

export const remindersCompleteContract = defineEndpoint({
  apiSlug: "apple-reminders",
  apiName: "Apple Reminders",
  operationSlug: "reminders.complete",
  httpMethod: "POST",
  pathPattern: "/reminders/{reminderId}/complete",
  description: "Mark a reminder complete or incomplete",
  operationType: "UPDATE",
  defaultApprovalMode: "MANUAL",
  validApprovalModes: ["AUTO", "MANUAL", "BLOCK"],
  executionLocation: "IOS_DEVICE",
  authorityMode: "DEVICE_PERMISSION",
  requestBodySchema,
  responseSchema,
  pathParamsSchema
})

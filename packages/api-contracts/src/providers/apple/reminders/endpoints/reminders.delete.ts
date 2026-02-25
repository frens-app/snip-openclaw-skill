import { z } from "zod"
import { defineEndpoint } from "../../../../registry/defineEndpoint.js"

const pathParamsSchema = z
  .object({
    reminderId: z.string().min(1)
  })
  .strict()

const responseSchema = z
  .object({
    id: z.string(),
    deleted: z.literal(true)
  })
  .passthrough()

export const remindersDeleteContract = defineEndpoint({
  apiSlug: "apple-reminders",
  apiName: "Apple Reminders",
  operationSlug: "reminders.delete",
  httpMethod: "DELETE",
  pathPattern: "/reminders/{reminderId}",
  description: "Delete a reminder",
  operationType: "DELETE",
  defaultApprovalMode: "MANUAL",
  validApprovalModes: ["AUTO", "MANUAL", "BLOCK"],
  executionLocation: "IOS_DEVICE",
  authorityMode: "DEVICE_PERMISSION",
  responseSchema,
  pathParamsSchema
})

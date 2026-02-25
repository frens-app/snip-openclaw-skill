import { z } from "zod"
import { GmailMessageSchema } from "../types/message.js"
import { defineEndpoint } from "../../../../registry/defineEndpoint.js"

const pathParamsSchema = z
  .object({
    userId: z.string().min(1)
  })
  .strict()

const requestBodySchema = z
  .object({
    raw: z.string().optional(),
    threadId: z.string().optional()
  })
  .strict()
  .refine((value) => Boolean(value.raw), {
    message: "raw is required"
  })

const responseSchema = GmailMessageSchema

export const messagesSendContract = defineEndpoint({
  apiSlug: "google-gmail",
  apiName: "Google Gmail",
  operationSlug: "messages.send",
  httpMethod: "POST",
  pathPattern: "/gmail/v1/users/{userId}/messages/send",
  description: "Send an email message via Gmail",
  operationType: "WRITE",
  defaultApprovalMode: "MANUAL",
  validApprovalModes: ["MANUAL", "BLOCK"],
  executionLocation: "SERVER_PROVIDER",
  authorityMode: "OAUTH2",
  requestBodySchema,
  responseSchema,
  pathParamsSchema
})

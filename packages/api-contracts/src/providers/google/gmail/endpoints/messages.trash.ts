import { z } from "zod"
import { GmailMessageSchema } from "../types/message.js"
import { defineEndpoint } from "../../../../registry/defineEndpoint.js"

const pathParamsSchema = z
  .object({
    userId: z.string().min(1),
    messageId: z.string().min(1)
  })
  .strict()

const responseSchema = GmailMessageSchema

export const messagesTrashContract = defineEndpoint({
  apiSlug: "google-gmail",
  apiName: "Google Gmail",
  operationSlug: "messages.trash",
  httpMethod: "POST",
  pathPattern: "/gmail/v1/users/{userId}/messages/{messageId}/trash",
  description: "Move an email message to trash",
  operationType: "DELETE",
  defaultApprovalMode: "MANUAL",
  validApprovalModes: ["MANUAL", "BLOCK"],
  executionLocation: "SERVER_PROVIDER",
  authorityMode: "OAUTH2",
  responseSchema,
  pathParamsSchema
})

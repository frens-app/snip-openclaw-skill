import { z } from "zod"
import { GmailMessageSchema } from "../types/message.js"
import { defineEndpoint } from "../../../../registry/defineEndpoint.js"

const querySchema = z
  .object({
    maxResults: z.coerce.number().int().min(1).max(500).optional(),
    pageToken: z.string().optional(),
    q: z.string().optional(),
    includeSpamTrash: z.coerce.boolean().optional()
  })
  .strict()

const pathParamsSchema = z
  .object({
    userId: z.string().min(1)
  })
  .strict()

const responseSchema = z
  .object({
    messages: z.array(GmailMessageSchema).optional(),
    nextPageToken: z.string().optional(),
    resultSizeEstimate: z.number().optional()
  })
  .passthrough()

export const messagesListContract = defineEndpoint({
  apiSlug: "google-gmail",
  apiName: "Google Gmail",
  operationSlug: "messages.list",
  httpMethod: "GET",
  pathPattern: "/gmail/v1/users/{userId}/messages",
  description: "List Gmail messages for a user",
  operationType: "READ",
  defaultApprovalMode: "AUTO",
  validApprovalModes: ["AUTO", "MANUAL", "BLOCK"],
  executionLocation: "SERVER_PROVIDER",
  authorityMode: "OAUTH2",
  querySchema,
  responseSchema,
  pathParamsSchema
})

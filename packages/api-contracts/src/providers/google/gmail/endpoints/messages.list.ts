import { z } from "zod"
import { GmailMessageSchema } from "../types/message.js"
import { defineEndpoint } from "../../../../registry/defineEndpoint.js"
import { messagesListMetadataDefinition } from "../metadata.js"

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
  ...messagesListMetadataDefinition,
  querySchema,
  responseSchema,
  pathParamsSchema
})

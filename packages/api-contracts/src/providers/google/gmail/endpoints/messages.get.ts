import { z } from "zod"
import { GmailMessageSchema } from "../types/message.js"
import { defineEndpoint } from "../../../../registry/defineEndpoint.js"
import { messagesGetMetadataDefinition } from "../metadata.js"

const pathParamsSchema = z
  .object({
    userId: z.string().min(1),
    messageId: z.string().min(1)
  })
  .strict()

const responseSchema = GmailMessageSchema

export const messagesGetContract = defineEndpoint({
  ...messagesGetMetadataDefinition,
  responseSchema,
  pathParamsSchema
})

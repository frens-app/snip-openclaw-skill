import { z } from "zod"
import { GmailMessageSchema } from "../types/message.js"
import { defineEndpoint } from "../../../../registry/defineEndpoint.js"
import { messagesSendMetadataDefinition } from "../metadata.js"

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
  ...messagesSendMetadataDefinition,
  requestBodySchema,
  responseSchema,
  pathParamsSchema
})

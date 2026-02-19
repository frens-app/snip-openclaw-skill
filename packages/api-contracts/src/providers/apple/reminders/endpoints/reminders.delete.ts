import { z } from "zod"
import { defineEndpoint } from "../../../../registry/defineEndpoint.js"
import { remindersDeleteMetadataDefinition } from "../metadata.js"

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
  ...remindersDeleteMetadataDefinition,
  responseSchema,
  pathParamsSchema
})

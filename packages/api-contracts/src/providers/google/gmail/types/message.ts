import { z } from "zod"

export const GmailMessageSchema = z
  .object({
    id: z.string(),
    threadId: z.string().optional(),
    labelIds: z.array(z.string()).optional(),
    snippet: z.string().optional(),
    historyId: z.string().optional(),
    internalDate: z.string().optional(),
    sizeEstimate: z.number().optional(),
    raw: z.string().optional()
  })
  .passthrough()

export type GmailMessage = z.infer<typeof GmailMessageSchema>

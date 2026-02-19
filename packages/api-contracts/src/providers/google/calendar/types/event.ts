import { z } from "zod"

export const GoogleCalendarEventDateTimeSchema = z
  .object({
    date: z.string().optional(),
    dateTime: z.string().optional(),
    timeZone: z.string().optional()
  })
  .strict()

export const GoogleCalendarEventSchema = z
  .object({
    id: z.string().optional(),
    status: z.string().optional(),
    summary: z.string().optional(),
    description: z.string().optional(),
    location: z.string().optional(),
    start: GoogleCalendarEventDateTimeSchema.optional(),
    end: GoogleCalendarEventDateTimeSchema.optional()
  })
  .passthrough()

export type GoogleCalendarEvent = z.infer<typeof GoogleCalendarEventSchema>

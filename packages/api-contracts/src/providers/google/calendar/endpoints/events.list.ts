import { z } from "zod"
import { GoogleCalendarEventSchema } from "../types/event.js"
import { defineEndpoint } from "../../../../registry/defineEndpoint.js"

const querySchema = z
  .object({
    alwaysIncludeEmail: z.coerce.boolean().optional(),
    eventTypes: z
      .enum([
        "birthday",
        "default",
        "focusTime",
        "fromGmail",
        "outOfOffice",
        "workingLocation"
      ])
      .optional(),
    iCalUID: z.string().optional(),
    maxAttendees: z.coerce.number().int().min(1).optional(),
    maxResults: z.coerce.number().int().min(1).max(2500).optional(),
    pageToken: z.string().optional(),
    privateExtendedProperty: z.string().optional(),
    q: z.string().optional(),
    sharedExtendedProperty: z.string().optional(),
    showDeleted: z.coerce.boolean().optional(),
    showHiddenInvitations: z.coerce.boolean().optional(),
    timeMin: z.string().datetime({ offset: true }).optional(),
    timeMax: z.string().datetime({ offset: true }).optional(),
    timeZone: z.string().optional(),
    updatedMin: z.string().datetime({ offset: true }).optional(),
    singleEvents: z.coerce.boolean().optional(),
    orderBy: z.enum(["startTime", "updated"]).optional(),
    syncToken: z.string().optional()
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.orderBy === "startTime" && value.singleEvents !== true) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["orderBy"],
        message: "orderBy=startTime requires singleEvents=true"
      })
    }

    if (value.timeMin && value.timeMax) {
      const min = Date.parse(value.timeMin)
      const max = Date.parse(value.timeMax)
      if (!Number.isNaN(min) && !Number.isNaN(max) && min >= max) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["timeMax"],
          message: "timeMax must be greater than timeMin"
        })
      }
    }

    if (value.syncToken) {
      const disallowedWithSyncToken = [
        "iCalUID",
        "orderBy",
        "privateExtendedProperty",
        "q",
        "sharedExtendedProperty",
        "timeMin",
        "timeMax",
        "updatedMin"
      ] as const

      for (const key of disallowedWithSyncToken) {
        if (value[key] !== undefined) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [key],
            message: `${key} cannot be used with syncToken`
          })
        }
      }
    }
  })

const pathParamsSchema = z
  .object({
    calendarId: z.string().min(1).default("primary")
  })
  .strict()

const responseSchema = z
  .object({
    items: z.array(GoogleCalendarEventSchema).optional(),
    nextPageToken: z.string().optional(),
    nextSyncToken: z.string().optional(),
    summary: z.string().optional()
  })
  .passthrough()

export const eventsListContract = defineEndpoint({
  apiSlug: "google-calendar",
  apiName: "Google Calendar",
  operationSlug: "events.list",
  httpMethod: "GET",
  pathPattern: "/calendar/v3/calendars/{calendarId}/events",
  description: "List calendar events",
  operationType: "READ",
  defaultApprovalMode: "AUTO",
  validApprovalModes: ["AUTO", "MANUAL", "BLOCK"],
  executionLocation: "SERVER_PROVIDER",
  authorityMode: "OAUTH2",
  querySchema,
  responseSchema,
  pathParamsSchema
})

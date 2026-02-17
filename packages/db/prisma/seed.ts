import { PrismaPg } from "@prisma/adapter-pg"
import {
  PrismaClient,
  ApprovalMode,
  ApiEndpointOperationType,
  Prisma,
  ApiExecutionLocation,
  ApiAuthorityMode
} from "@prisma/client"
import { Pool } from "pg"

const databaseUrl = process.env.DATABASE_URL ?? "postgresql://postgres:postgres@localhost:5432/snip"
const pool = new Pool({
  connectionString: databaseUrl
})
const adapter = new PrismaPg(pool)
const prisma = new PrismaClient({ adapter })

type SeedApi = {
  slug: string
  name: string
  baseUrl: string
  iconUrl: string
  defaultExecutionLocation: ApiExecutionLocation
  defaultAuthorityMode: ApiAuthorityMode
  oauthConfig?: Record<string, unknown>
  endpoints: {
    slug: string
    httpMethod?: string
    pathPattern: string
    description: string
    operationType: ApiEndpointOperationType
    defaultApprovalMode: ApprovalMode
    validApprovalModes: ApprovalMode[]
    executionLocation: ApiExecutionLocation
    authorityMode: ApiAuthorityMode
  }[]
}

const registry: SeedApi[] = [
  {
    slug: "google-gmail",
    name: "Google Gmail",
    baseUrl: "https://gmail.googleapis.com",
    iconUrl:
      "https://images.icon-icons.com/2631/PNG/512/gmail_new_logo_icon_159149.png",
    defaultExecutionLocation: ApiExecutionLocation.SERVER_PROVIDER,
    defaultAuthorityMode: ApiAuthorityMode.OAUTH2,
    oauthConfig: {
      authUrl: "https://accounts.google.com/o/oauth2/v2/auth",
      tokenUrl: "https://oauth2.googleapis.com/token",
      scopes: [
        "https://www.googleapis.com/auth/gmail.readonly",
        "https://www.googleapis.com/auth/gmail.send",
        "https://www.googleapis.com/auth/gmail.modify"
      ]
    },
    endpoints: [
      {
        slug: "messages.list",
        httpMethod: "GET",
        pathPattern: "/gmail/v1/users/{userId}/messages",
        description: "List Gmail messages for a user",
        operationType: ApiEndpointOperationType.READ,
        defaultApprovalMode: ApprovalMode.AUTO,
        validApprovalModes: [ApprovalMode.AUTO, ApprovalMode.MANUAL, ApprovalMode.BLOCK],
        executionLocation: ApiExecutionLocation.SERVER_PROVIDER,
        authorityMode: ApiAuthorityMode.OAUTH2
      },
      {
        slug: "messages.get",
        httpMethod: "GET",
        pathPattern: "/gmail/v1/users/{userId}/messages/{messageId}",
        description: "Fetch a Gmail message",
        operationType: ApiEndpointOperationType.READ,
        defaultApprovalMode: ApprovalMode.AUTO,
        validApprovalModes: [ApprovalMode.AUTO, ApprovalMode.MANUAL, ApprovalMode.BLOCK],
        executionLocation: ApiExecutionLocation.SERVER_PROVIDER,
        authorityMode: ApiAuthorityMode.OAUTH2
      },
      {
        slug: "messages.send",
        httpMethod: "POST",
        pathPattern: "/gmail/v1/users/{userId}/messages/send",
        description: "Send an email message via Gmail",
        operationType: ApiEndpointOperationType.WRITE,
        defaultApprovalMode: ApprovalMode.MANUAL,
        validApprovalModes: [ApprovalMode.MANUAL, ApprovalMode.BLOCK],
        executionLocation: ApiExecutionLocation.SERVER_PROVIDER,
        authorityMode: ApiAuthorityMode.OAUTH2
      },
      {
        slug: "messages.trash",
        httpMethod: "POST",
        pathPattern: "/gmail/v1/users/{userId}/messages/{messageId}/trash",
        description: "Move an email message to trash",
        operationType: ApiEndpointOperationType.DELETE,
        defaultApprovalMode: ApprovalMode.MANUAL,
        validApprovalModes: [ApprovalMode.MANUAL, ApprovalMode.BLOCK],
        executionLocation: ApiExecutionLocation.SERVER_PROVIDER,
        authorityMode: ApiAuthorityMode.OAUTH2
      }
    ]
  },
  {
    slug: "google-calendar",
    name: "Google Calendar",
    baseUrl: "https://www.googleapis.com",
    iconUrl:
      "https://ssl.gstatic.com/calendar/images/dynamiclogo_2020q4/calendar_13_2x.png",
    defaultExecutionLocation: ApiExecutionLocation.SERVER_PROVIDER,
    defaultAuthorityMode: ApiAuthorityMode.OAUTH2,
    oauthConfig: {
      authUrl: "https://accounts.google.com/o/oauth2/v2/auth",
      tokenUrl: "https://oauth2.googleapis.com/token",
      scopes: ["https://www.googleapis.com/auth/calendar"]
    },
    endpoints: [
      {
        slug: "events.list",
        httpMethod: "GET",
        pathPattern: "/calendar/v3/calendars/{calendarId}/events",
        description: "List calendar events",
        operationType: ApiEndpointOperationType.READ,
        defaultApprovalMode: ApprovalMode.AUTO,
        validApprovalModes: [ApprovalMode.AUTO, ApprovalMode.MANUAL, ApprovalMode.BLOCK],
        executionLocation: ApiExecutionLocation.SERVER_PROVIDER,
        authorityMode: ApiAuthorityMode.OAUTH2
      },
      {
        slug: "events.get",
        httpMethod: "GET",
        pathPattern: "/calendar/v3/calendars/{calendarId}/events/{eventId}",
        description: "Get a calendar event",
        operationType: ApiEndpointOperationType.READ,
        defaultApprovalMode: ApprovalMode.AUTO,
        validApprovalModes: [ApprovalMode.AUTO, ApprovalMode.MANUAL, ApprovalMode.BLOCK],
        executionLocation: ApiExecutionLocation.SERVER_PROVIDER,
        authorityMode: ApiAuthorityMode.OAUTH2
      },
      {
        slug: "events.insert",
        httpMethod: "POST",
        pathPattern: "/calendar/v3/calendars/{calendarId}/events",
        description: "Create a calendar event",
        operationType: ApiEndpointOperationType.WRITE,
        defaultApprovalMode: ApprovalMode.MANUAL,
        validApprovalModes: [ApprovalMode.MANUAL, ApprovalMode.BLOCK],
        executionLocation: ApiExecutionLocation.SERVER_PROVIDER,
        authorityMode: ApiAuthorityMode.OAUTH2
      },
      {
        slug: "events.update",
        httpMethod: "PUT",
        pathPattern: "/calendar/v3/calendars/{calendarId}/events/{eventId}",
        description: "Update a calendar event",
        operationType: ApiEndpointOperationType.UPDATE,
        defaultApprovalMode: ApprovalMode.MANUAL,
        validApprovalModes: [ApprovalMode.MANUAL, ApprovalMode.BLOCK],
        executionLocation: ApiExecutionLocation.SERVER_PROVIDER,
        authorityMode: ApiAuthorityMode.OAUTH2
      },
      {
        slug: "events.delete",
        httpMethod: "DELETE",
        pathPattern: "/calendar/v3/calendars/{calendarId}/events/{eventId}",
        description: "Delete a calendar event",
        operationType: ApiEndpointOperationType.DELETE,
        defaultApprovalMode: ApprovalMode.MANUAL,
        validApprovalModes: [ApprovalMode.MANUAL, ApprovalMode.BLOCK],
        executionLocation: ApiExecutionLocation.SERVER_PROVIDER,
        authorityMode: ApiAuthorityMode.OAUTH2
      }
    ]
  },
  {
    slug: "apple-reminders",
    name: "Apple Reminders",
    baseUrl: "device://eventkit/reminders",
    iconUrl:
      "https://help.apple.com/assets/6901605F8932D743590C1052/6901606051F5017DF90CB67F/en_US/e80a0db07aa2b3fc9a59429945fe082a.png",
    defaultExecutionLocation: ApiExecutionLocation.IOS_DEVICE,
    defaultAuthorityMode: ApiAuthorityMode.DEVICE_PERMISSION,
    endpoints: [
      {
        slug: "lists.list",
        httpMethod: "GET",
        pathPattern: "/reminders/lists",
        description: "List reminder lists available on device",
        operationType: ApiEndpointOperationType.READ,
        defaultApprovalMode: ApprovalMode.MANUAL,
        validApprovalModes: [ApprovalMode.MANUAL, ApprovalMode.BLOCK],
        executionLocation: ApiExecutionLocation.IOS_DEVICE,
        authorityMode: ApiAuthorityMode.DEVICE_PERMISSION
      },
      {
        slug: "reminders.list",
        httpMethod: "GET",
        pathPattern: "/reminders",
        description: "List reminders on device",
        operationType: ApiEndpointOperationType.READ,
        defaultApprovalMode: ApprovalMode.MANUAL,
        validApprovalModes: [ApprovalMode.MANUAL, ApprovalMode.BLOCK],
        executionLocation: ApiExecutionLocation.IOS_DEVICE,
        authorityMode: ApiAuthorityMode.DEVICE_PERMISSION
      },
      {
        slug: "reminders.get",
        httpMethod: "GET",
        pathPattern: "/reminders/{reminderId}",
        description: "Fetch a reminder by id",
        operationType: ApiEndpointOperationType.READ,
        defaultApprovalMode: ApprovalMode.MANUAL,
        validApprovalModes: [ApprovalMode.MANUAL, ApprovalMode.BLOCK],
        executionLocation: ApiExecutionLocation.IOS_DEVICE,
        authorityMode: ApiAuthorityMode.DEVICE_PERMISSION
      },
      {
        slug: "reminders.create",
        httpMethod: "POST",
        pathPattern: "/reminders",
        description: "Create a reminder",
        operationType: ApiEndpointOperationType.WRITE,
        defaultApprovalMode: ApprovalMode.MANUAL,
        validApprovalModes: [ApprovalMode.MANUAL, ApprovalMode.BLOCK],
        executionLocation: ApiExecutionLocation.IOS_DEVICE,
        authorityMode: ApiAuthorityMode.DEVICE_PERMISSION
      },
      {
        slug: "reminders.update",
        httpMethod: "PATCH",
        pathPattern: "/reminders/{reminderId}",
        description: "Update a reminder",
        operationType: ApiEndpointOperationType.UPDATE,
        defaultApprovalMode: ApprovalMode.MANUAL,
        validApprovalModes: [ApprovalMode.MANUAL, ApprovalMode.BLOCK],
        executionLocation: ApiExecutionLocation.IOS_DEVICE,
        authorityMode: ApiAuthorityMode.DEVICE_PERMISSION
      },
      {
        slug: "reminders.complete",
        httpMethod: "POST",
        pathPattern: "/reminders/{reminderId}/complete",
        description: "Mark a reminder complete or incomplete",
        operationType: ApiEndpointOperationType.UPDATE,
        defaultApprovalMode: ApprovalMode.MANUAL,
        validApprovalModes: [ApprovalMode.MANUAL, ApprovalMode.BLOCK],
        executionLocation: ApiExecutionLocation.IOS_DEVICE,
        authorityMode: ApiAuthorityMode.DEVICE_PERMISSION
      },
      {
        slug: "reminders.delete",
        httpMethod: "DELETE",
        pathPattern: "/reminders/{reminderId}",
        description: "Delete a reminder",
        operationType: ApiEndpointOperationType.DELETE,
        defaultApprovalMode: ApprovalMode.MANUAL,
        validApprovalModes: [ApprovalMode.MANUAL, ApprovalMode.BLOCK],
        executionLocation: ApiExecutionLocation.IOS_DEVICE,
        authorityMode: ApiAuthorityMode.DEVICE_PERMISSION
      }
    ]
  }
]

async function main() {
  for (const apiEntry of registry) {
    const api = await prisma.api.upsert({
      where: { slug: apiEntry.slug },
      update: {
        name: apiEntry.name,
        baseUrl: apiEntry.baseUrl,
        iconUrl: apiEntry.iconUrl,
        defaultExecutionLocation: apiEntry.defaultExecutionLocation,
        defaultAuthorityMode: apiEntry.defaultAuthorityMode,
        oauthConfig: (apiEntry.oauthConfig as Prisma.InputJsonValue | undefined) ?? Prisma.DbNull,
        disabledAt: null,
        disabledReasonCode: null,
        disabledReason: null
      },
      create: {
        slug: apiEntry.slug,
        name: apiEntry.name,
        baseUrl: apiEntry.baseUrl,
        iconUrl: apiEntry.iconUrl,
        defaultExecutionLocation: apiEntry.defaultExecutionLocation,
        defaultAuthorityMode: apiEntry.defaultAuthorityMode,
        oauthConfig: (apiEntry.oauthConfig as Prisma.InputJsonValue | undefined) ?? Prisma.DbNull
      }
    })

    for (const endpoint of apiEntry.endpoints) {
      await prisma.apiEndpoint.upsert({
        where: {
          apiId_slug: {
            apiId: api.id,
            slug: endpoint.slug
          }
        },
        update: {
          httpMethod: endpoint.httpMethod,
          pathPattern: endpoint.pathPattern,
          operationType: endpoint.operationType,
          description: endpoint.description,
          defaultApprovalMode: endpoint.defaultApprovalMode,
          validApprovalModes: endpoint.validApprovalModes,
          executionLocation: endpoint.executionLocation,
          authorityMode: endpoint.authorityMode,
          disabledAt: null,
          disabledReasonCode: null,
          disabledReason: null
        },
        create: {
          apiId: api.id,
          slug: endpoint.slug,
          httpMethod: endpoint.httpMethod,
          pathPattern: endpoint.pathPattern,
          operationType: endpoint.operationType,
          description: endpoint.description,
          defaultApprovalMode: endpoint.defaultApprovalMode,
          validApprovalModes: endpoint.validApprovalModes,
          executionLocation: endpoint.executionLocation,
          authorityMode: endpoint.authorityMode
        }
      })
    }
  }
}

main()
  .then(async () => {
    await prisma.$disconnect()
    await pool.end()
  })
  .catch(async (error) => {
    console.error("Seed failed", error)
    await prisma.$disconnect()
    await pool.end()
    process.exit(1)
  })

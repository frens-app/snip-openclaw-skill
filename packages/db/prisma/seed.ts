import { PrismaPg } from "@prisma/adapter-pg"
import {
  PrismaClient,
  ApprovalMode,
  DangerLevel,
  Prisma,
  ApiExecutionLocation,
  ApiAuthorityMode
} from "@prisma/client"
import { Pool } from "pg"

const databaseUrl =
  process.env.DATABASE_URL ?? "postgresql://postgres:postgres@localhost:5432/snip"
const pool = new Pool({
  connectionString: databaseUrl
})
const adapter = new PrismaPg(pool)
const prisma = new PrismaClient({ adapter })

type SeedApi = {
  slug: string
  name: string
  baseUrl: string
  authType: "oauth2" | "api_key"
  iconUrl: string
  defaultExecutionLocation: ApiExecutionLocation
  defaultAuthorityMode: ApiAuthorityMode
  oauthConfig?: Record<string, unknown>
  endpoints: {
    slug: string
    method: string
    pathPattern: string
    description: string
    dangerLevel: DangerLevel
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
    authType: "oauth2",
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
        method: "GET",
        pathPattern: "/gmail/v1/users/{userId}/messages",
        description: "List Gmail messages for a user",
        dangerLevel: DangerLevel.READ,
        defaultApprovalMode: ApprovalMode.AUTO,
        validApprovalModes: [ApprovalMode.AUTO, ApprovalMode.NOTIFY, ApprovalMode.BLOCK],
        executionLocation: ApiExecutionLocation.SERVER_PROVIDER,
        authorityMode: ApiAuthorityMode.OAUTH2
      },
      {
        slug: "messages.get",
        method: "GET",
        pathPattern: "/gmail/v1/users/{userId}/messages/{messageId}",
        description: "Fetch a Gmail message",
        dangerLevel: DangerLevel.READ,
        defaultApprovalMode: ApprovalMode.AUTO,
        validApprovalModes: [ApprovalMode.AUTO, ApprovalMode.NOTIFY, ApprovalMode.BLOCK],
        executionLocation: ApiExecutionLocation.SERVER_PROVIDER,
        authorityMode: ApiAuthorityMode.OAUTH2
      },
      {
        slug: "messages.send",
        method: "POST",
        pathPattern: "/gmail/v1/users/{userId}/messages/send",
        description: "Send an email message via Gmail",
        dangerLevel: DangerLevel.WRITE,
        defaultApprovalMode: ApprovalMode.NOTIFY,
        validApprovalModes: [ApprovalMode.NOTIFY, ApprovalMode.BLOCK],
        executionLocation: ApiExecutionLocation.SERVER_PROVIDER,
        authorityMode: ApiAuthorityMode.OAUTH2
      },
      {
        slug: "messages.trash",
        method: "POST",
        pathPattern: "/gmail/v1/users/{userId}/messages/{messageId}/trash",
        description: "Move an email message to trash",
        dangerLevel: DangerLevel.DELETE,
        defaultApprovalMode: ApprovalMode.NOTIFY,
        validApprovalModes: [ApprovalMode.NOTIFY, ApprovalMode.BLOCK],
        executionLocation: ApiExecutionLocation.SERVER_PROVIDER,
        authorityMode: ApiAuthorityMode.OAUTH2
      }
    ]
  },
  {
    slug: "google-calendar",
    name: "Google Calendar",
    baseUrl: "https://www.googleapis.com",
    authType: "oauth2",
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
        method: "GET",
        pathPattern: "/calendar/v3/calendars/{calendarId}/events",
        description: "List calendar events",
        dangerLevel: DangerLevel.READ,
        defaultApprovalMode: ApprovalMode.AUTO,
        validApprovalModes: [ApprovalMode.AUTO, ApprovalMode.NOTIFY, ApprovalMode.BLOCK],
        executionLocation: ApiExecutionLocation.SERVER_PROVIDER,
        authorityMode: ApiAuthorityMode.OAUTH2
      },
      {
        slug: "events.get",
        method: "GET",
        pathPattern: "/calendar/v3/calendars/{calendarId}/events/{eventId}",
        description: "Get a calendar event",
        dangerLevel: DangerLevel.READ,
        defaultApprovalMode: ApprovalMode.AUTO,
        validApprovalModes: [ApprovalMode.AUTO, ApprovalMode.NOTIFY, ApprovalMode.BLOCK],
        executionLocation: ApiExecutionLocation.SERVER_PROVIDER,
        authorityMode: ApiAuthorityMode.OAUTH2
      },
      {
        slug: "events.insert",
        method: "POST",
        pathPattern: "/calendar/v3/calendars/{calendarId}/events",
        description: "Create a calendar event",
        dangerLevel: DangerLevel.WRITE,
        defaultApprovalMode: ApprovalMode.NOTIFY,
        validApprovalModes: [ApprovalMode.NOTIFY, ApprovalMode.BLOCK],
        executionLocation: ApiExecutionLocation.SERVER_PROVIDER,
        authorityMode: ApiAuthorityMode.OAUTH2
      },
      {
        slug: "events.update",
        method: "PUT",
        pathPattern: "/calendar/v3/calendars/{calendarId}/events/{eventId}",
        description: "Update a calendar event",
        dangerLevel: DangerLevel.UPDATE,
        defaultApprovalMode: ApprovalMode.NOTIFY,
        validApprovalModes: [ApprovalMode.NOTIFY, ApprovalMode.BLOCK],
        executionLocation: ApiExecutionLocation.SERVER_PROVIDER,
        authorityMode: ApiAuthorityMode.OAUTH2
      },
      {
        slug: "events.delete",
        method: "DELETE",
        pathPattern: "/calendar/v3/calendars/{calendarId}/events/{eventId}",
        description: "Delete a calendar event",
        dangerLevel: DangerLevel.DELETE,
        defaultApprovalMode: ApprovalMode.NOTIFY,
        validApprovalModes: [ApprovalMode.NOTIFY, ApprovalMode.BLOCK],
        executionLocation: ApiExecutionLocation.SERVER_PROVIDER,
        authorityMode: ApiAuthorityMode.OAUTH2
      }
    ]
  },
  {
    slug: "apple-reminders",
    name: "Apple Reminders",
    baseUrl: "device://eventkit/reminders",
    authType: "api_key",
    iconUrl:
      "https://help.apple.com/assets/6901605F8932D743590C1052/6901606051F5017DF90CB67F/en_US/e80a0db07aa2b3fc9a59429945fe082a.png",
    defaultExecutionLocation: ApiExecutionLocation.IOS_DEVICE,
    defaultAuthorityMode: ApiAuthorityMode.DEVICE_PERMISSION,
    endpoints: [
      {
        slug: "lists.list",
        method: "GET",
        pathPattern: "/reminders/lists",
        description: "List reminder lists available on device",
        dangerLevel: DangerLevel.READ,
        defaultApprovalMode: ApprovalMode.NOTIFY,
        validApprovalModes: [ApprovalMode.NOTIFY, ApprovalMode.BLOCK],
        executionLocation: ApiExecutionLocation.IOS_DEVICE,
        authorityMode: ApiAuthorityMode.DEVICE_PERMISSION
      },
      {
        slug: "reminders.list",
        method: "GET",
        pathPattern: "/reminders",
        description: "List reminders on device",
        dangerLevel: DangerLevel.READ,
        defaultApprovalMode: ApprovalMode.NOTIFY,
        validApprovalModes: [ApprovalMode.NOTIFY, ApprovalMode.BLOCK],
        executionLocation: ApiExecutionLocation.IOS_DEVICE,
        authorityMode: ApiAuthorityMode.DEVICE_PERMISSION
      },
      {
        slug: "reminders.get",
        method: "GET",
        pathPattern: "/reminders/{reminderId}",
        description: "Fetch a reminder by id",
        dangerLevel: DangerLevel.READ,
        defaultApprovalMode: ApprovalMode.NOTIFY,
        validApprovalModes: [ApprovalMode.NOTIFY, ApprovalMode.BLOCK],
        executionLocation: ApiExecutionLocation.IOS_DEVICE,
        authorityMode: ApiAuthorityMode.DEVICE_PERMISSION
      },
      {
        slug: "reminders.create",
        method: "POST",
        pathPattern: "/reminders",
        description: "Create a reminder",
        dangerLevel: DangerLevel.WRITE,
        defaultApprovalMode: ApprovalMode.NOTIFY,
        validApprovalModes: [ApprovalMode.NOTIFY, ApprovalMode.BLOCK],
        executionLocation: ApiExecutionLocation.IOS_DEVICE,
        authorityMode: ApiAuthorityMode.DEVICE_PERMISSION
      },
      {
        slug: "reminders.update",
        method: "PATCH",
        pathPattern: "/reminders/{reminderId}",
        description: "Update a reminder",
        dangerLevel: DangerLevel.UPDATE,
        defaultApprovalMode: ApprovalMode.NOTIFY,
        validApprovalModes: [ApprovalMode.NOTIFY, ApprovalMode.BLOCK],
        executionLocation: ApiExecutionLocation.IOS_DEVICE,
        authorityMode: ApiAuthorityMode.DEVICE_PERMISSION
      },
      {
        slug: "reminders.complete",
        method: "POST",
        pathPattern: "/reminders/{reminderId}/complete",
        description: "Mark a reminder complete or incomplete",
        dangerLevel: DangerLevel.UPDATE,
        defaultApprovalMode: ApprovalMode.NOTIFY,
        validApprovalModes: [ApprovalMode.NOTIFY, ApprovalMode.BLOCK],
        executionLocation: ApiExecutionLocation.IOS_DEVICE,
        authorityMode: ApiAuthorityMode.DEVICE_PERMISSION
      },
      {
        slug: "reminders.delete",
        method: "DELETE",
        pathPattern: "/reminders/{reminderId}",
        description: "Delete a reminder",
        dangerLevel: DangerLevel.DELETE,
        defaultApprovalMode: ApprovalMode.NOTIFY,
        validApprovalModes: [ApprovalMode.NOTIFY, ApprovalMode.BLOCK],
        executionLocation: ApiExecutionLocation.IOS_DEVICE,
        authorityMode: ApiAuthorityMode.DEVICE_PERMISSION
      }
    ]
  }
]

async function main() {
  // Remove deprecated Spotify integration from seed-managed APIs.
  const spotifyApi = await prisma.api.findUnique({
    where: { slug: "spotify" },
    select: { id: true }
  })

  if (spotifyApi) {
    await prisma.$transaction(async (tx) => {
      await tx.agentPermission.deleteMany({
        where: {
          endpoint: {
            apiId: spotifyApi.id
          }
        }
      })
      await tx.userApiConnection.deleteMany({
        where: { apiId: spotifyApi.id }
      })
      await tx.apiEndpoint.deleteMany({
        where: { apiId: spotifyApi.id }
      })
      await tx.api.delete({
        where: { id: spotifyApi.id }
      })
    })
  }

  for (const apiEntry of registry) {
    const api = await prisma.api.upsert({
      where: { slug: apiEntry.slug },
      update: {
        name: apiEntry.name,
        baseUrl: apiEntry.baseUrl,
        authType: apiEntry.authType,
        iconUrl: apiEntry.iconUrl,
        defaultExecutionLocation: apiEntry.defaultExecutionLocation,
        defaultAuthorityMode: apiEntry.defaultAuthorityMode,
        oauthConfig: (apiEntry.oauthConfig as Prisma.InputJsonValue | undefined) ?? Prisma.DbNull
      },
      create: {
        slug: apiEntry.slug,
        name: apiEntry.name,
        baseUrl: apiEntry.baseUrl,
        authType: apiEntry.authType,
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
          method: endpoint.method,
          pathPattern: endpoint.pathPattern,
          dangerLevel: endpoint.dangerLevel,
          description: endpoint.description,
          defaultApprovalMode: endpoint.defaultApprovalMode,
          validApprovalModes: endpoint.validApprovalModes,
          executionLocation: endpoint.executionLocation,
          authorityMode: endpoint.authorityMode
        },
        create: {
          apiId: api.id,
          slug: endpoint.slug,
          method: endpoint.method,
          pathPattern: endpoint.pathPattern,
          dangerLevel: endpoint.dangerLevel,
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

import { PrismaPg } from "@prisma/adapter-pg"
import { PrismaClient, ApprovalMode, DangerLevel, Prisma } from "@prisma/client"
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
  oauthConfig?: Record<string, unknown>
  endpoints: {
    slug: string
    method: string
    pathPattern: string
    description: string
    dangerLevel: DangerLevel
    defaultApprovalMode: ApprovalMode
  }[]
}

const registry: SeedApi[] = [
  {
    slug: "google-gmail",
    name: "Google Gmail",
    baseUrl: "https://gmail.googleapis.com",
    authType: "oauth2",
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
        defaultApprovalMode: ApprovalMode.AUTO
      },
      {
        slug: "messages.get",
        method: "GET",
        pathPattern: "/gmail/v1/users/{userId}/messages/{messageId}",
        description: "Fetch a Gmail message",
        dangerLevel: DangerLevel.READ,
        defaultApprovalMode: ApprovalMode.AUTO
      },
      {
        slug: "messages.send",
        method: "POST",
        pathPattern: "/gmail/v1/users/{userId}/messages/send",
        description: "Send an email message via Gmail",
        dangerLevel: DangerLevel.WRITE,
        defaultApprovalMode: ApprovalMode.NOTIFY
      },
      {
        slug: "messages.trash",
        method: "POST",
        pathPattern: "/gmail/v1/users/{userId}/messages/{messageId}/trash",
        description: "Move an email message to trash",
        dangerLevel: DangerLevel.DELETE,
        defaultApprovalMode: ApprovalMode.NOTIFY
      }
    ]
  },
  {
    slug: "google-calendar",
    name: "Google Calendar",
    baseUrl: "https://www.googleapis.com",
    authType: "oauth2",
    oauthConfig: {
      authUrl: "https://accounts.google.com/o/oauth2/v2/auth",
      tokenUrl: "https://oauth2.googleapis.com/token",
      scopes: [
        "https://www.googleapis.com/auth/calendar.readonly",
        "https://www.googleapis.com/auth/calendar.events"
      ]
    },
    endpoints: [
      {
        slug: "events.list",
        method: "GET",
        pathPattern: "/calendar/v3/calendars/{calendarId}/events",
        description: "List calendar events",
        dangerLevel: DangerLevel.READ,
        defaultApprovalMode: ApprovalMode.AUTO
      },
      {
        slug: "events.get",
        method: "GET",
        pathPattern: "/calendar/v3/calendars/{calendarId}/events/{eventId}",
        description: "Get a calendar event",
        dangerLevel: DangerLevel.READ,
        defaultApprovalMode: ApprovalMode.AUTO
      },
      {
        slug: "events.insert",
        method: "POST",
        pathPattern: "/calendar/v3/calendars/{calendarId}/events",
        description: "Create a calendar event",
        dangerLevel: DangerLevel.WRITE,
        defaultApprovalMode: ApprovalMode.NOTIFY
      },
      {
        slug: "events.update",
        method: "PUT",
        pathPattern: "/calendar/v3/calendars/{calendarId}/events/{eventId}",
        description: "Update a calendar event",
        dangerLevel: DangerLevel.UPDATE,
        defaultApprovalMode: ApprovalMode.NOTIFY
      },
      {
        slug: "events.delete",
        method: "DELETE",
        pathPattern: "/calendar/v3/calendars/{calendarId}/events/{eventId}",
        description: "Delete a calendar event",
        dangerLevel: DangerLevel.DELETE,
        defaultApprovalMode: ApprovalMode.NOTIFY
      }
    ]
  },
  {
    slug: "spotify",
    name: "Spotify",
    baseUrl: "https://api.spotify.com",
    authType: "oauth2",
    oauthConfig: {
      authUrl: "https://accounts.spotify.com/authorize",
      tokenUrl: "https://accounts.spotify.com/api/token",
      scopes: [
        "user-read-currently-playing",
        "playlist-read-private",
        "user-modify-playback-state"
      ]
    },
    endpoints: [
      {
        slug: "player.currently-playing",
        method: "GET",
        pathPattern: "/v1/me/player/currently-playing",
        description: "Get current Spotify playback",
        dangerLevel: DangerLevel.READ,
        defaultApprovalMode: ApprovalMode.AUTO
      },
      {
        slug: "playlists.list",
        method: "GET",
        pathPattern: "/v1/me/playlists",
        description: "List Spotify playlists",
        dangerLevel: DangerLevel.READ,
        defaultApprovalMode: ApprovalMode.AUTO
      },
      {
        slug: "playlists.get",
        method: "GET",
        pathPattern: "/v1/playlists/{playlistId}",
        description: "Get a Spotify playlist",
        dangerLevel: DangerLevel.READ,
        defaultApprovalMode: ApprovalMode.AUTO
      },
      {
        slug: "player.play",
        method: "PUT",
        pathPattern: "/v1/me/player/play",
        description: "Start or resume playback",
        dangerLevel: DangerLevel.WRITE,
        defaultApprovalMode: ApprovalMode.NOTIFY
      },
      {
        slug: "player.pause",
        method: "PUT",
        pathPattern: "/v1/me/player/pause",
        description: "Pause playback",
        dangerLevel: DangerLevel.WRITE,
        defaultApprovalMode: ApprovalMode.NOTIFY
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
        authType: apiEntry.authType,
        oauthConfig: (apiEntry.oauthConfig as Prisma.InputJsonValue | undefined) ?? Prisma.DbNull
      },
      create: {
        slug: apiEntry.slug,
        name: apiEntry.name,
        baseUrl: apiEntry.baseUrl,
        authType: apiEntry.authType,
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
          defaultApprovalMode: endpoint.defaultApprovalMode
        },
        create: {
          apiId: api.id,
          slug: endpoint.slug,
          method: endpoint.method,
          pathPattern: endpoint.pathPattern,
          dangerLevel: endpoint.dangerLevel,
          description: endpoint.description,
          defaultApprovalMode: endpoint.defaultApprovalMode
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

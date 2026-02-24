import type { FastifyPluginAsync } from "fastify"
import { DevicePlatform, NotificationPermissionStatus, PushProvider, prisma } from "@snip/db"

function parsePlatform(input: string | undefined): DevicePlatform | null {
  if (!input) {
    return null
  }

  const normalized = input.trim().toUpperCase()
  if (normalized === "IOS") {
    return "IOS"
  }

  if (normalized === "ANDROID") {
    return "ANDROID"
  }

  if (normalized === "MACOS") {
    return "MACOS"
  }

  if (normalized === "WEB") {
    return "WEB"
  }

  return null
}

function parseNotificationPermissionStatus(input: string | undefined): NotificationPermissionStatus | null {
  if (input === undefined) {
    return null
  }

  const normalized = input.trim().toUpperCase()
  if (normalized === "UNKNOWN") {
    return "UNKNOWN"
  }

  if (normalized === "ENABLED") {
    return "ENABLED"
  }

  if (normalized === "DISABLED") {
    return "DISABLED"
  }

  return null
}

const userDeviceRoutes: FastifyPluginAsync = async (app) => {
  app.post(
    "/upsert",
    {
      preHandler: [app.authenticate]
    },
    async (request, reply) => {
      if (!request.authUser) {
        return reply.status(401).send({ message: "Unauthorized" })
      }

      const body = (request.body ?? {}) as {
        installId?: string
        platform?: string
        name?: string
        osVersion?: string
        appVersion?: string
        buildNumber?: string
        pushToken?: string
        notificationPermissionStatus?: string
      }

      const installId = body.installId?.trim()
      if (!installId) {
        return reply.status(400).send({ message: "installId is required" })
      }

      const platform = parsePlatform(body.platform)
      if (!platform) {
        return reply.status(400).send({ message: "platform is required and must be IOS|ANDROID|MACOS|WEB" })
      }

      const notificationPermissionStatus = parseNotificationPermissionStatus(body.notificationPermissionStatus)
      if (body.notificationPermissionStatus !== undefined && !notificationPermissionStatus) {
        return reply
          .status(400)
          .send({ message: "notificationPermissionStatus must be UNKNOWN|ENABLED|DISABLED when provided" })
      }

      const now = new Date()

      const userDevice = await prisma.userDevice.upsert({
        where: {
          userId_installId: {
            userId: request.authUser.userId,
            installId
          }
        },
        update: {
          platform,
          name: body.name?.trim() || null,
          osVersion: body.osVersion?.trim() || null,
          appVersion: body.appVersion?.trim() || null,
          buildNumber: body.buildNumber?.trim() || null,
          pushProvider: body.pushToken ? PushProvider.APNS : null,
          pushToken: body.pushToken?.trim() || null,
          pushTokenUpdatedAt: body.pushToken ? now : null,
          ...(notificationPermissionStatus
            ? {
                notificationPermissionStatus,
                notificationPermissionCheckedAt: now
              }
            : {}),
          lastSeenAt: now
        },
        create: {
          userId: request.authUser.userId,
          installId,
          platform,
          name: body.name?.trim() || null,
          osVersion: body.osVersion?.trim() || null,
          appVersion: body.appVersion?.trim() || null,
          buildNumber: body.buildNumber?.trim() || null,
          pushProvider: body.pushToken ? PushProvider.APNS : null,
          pushToken: body.pushToken?.trim() || null,
          pushTokenUpdatedAt: body.pushToken ? now : null,
          ...(notificationPermissionStatus
            ? {
                notificationPermissionStatus,
                notificationPermissionCheckedAt: now
              }
            : {}),
          lastSeenAt: now
        }
      })

      return userDevice
    }
  )

  app.post(
    "/heartbeat",
    {
      preHandler: [app.authenticate]
    },
    async (request, reply) => {
      if (!request.authUser) {
        return reply.status(401).send({ message: "Unauthorized" })
      }

      const body = (request.body ?? {}) as {
        installId?: string
        osVersion?: string
        appVersion?: string
        buildNumber?: string
        pushToken?: string
        notificationPermissionStatus?: string
      }

      const installId = body.installId?.trim()
      if (!installId) {
        return reply.status(400).send({ message: "installId is required" })
      }

      const existing = await prisma.userDevice.findUnique({
        where: {
          userId_installId: {
            userId: request.authUser.userId,
            installId
          }
        }
      })

      if (!existing) {
        return reply.status(404).send({ message: "User device not found" })
      }

      const now = new Date()
      const notificationPermissionStatus = parseNotificationPermissionStatus(body.notificationPermissionStatus)
      if (body.notificationPermissionStatus !== undefined && !notificationPermissionStatus) {
        return reply
          .status(400)
          .send({ message: "notificationPermissionStatus must be UNKNOWN|ENABLED|DISABLED when provided" })
      }

      const updated = await prisma.userDevice.update({
        where: { id: existing.id },
        data: {
          osVersion: body.osVersion?.trim() || existing.osVersion,
          appVersion: body.appVersion?.trim() || existing.appVersion,
          buildNumber: body.buildNumber?.trim() || existing.buildNumber,
          pushProvider: body.pushToken ? PushProvider.APNS : existing.pushProvider,
          pushToken: body.pushToken?.trim() || existing.pushToken,
          pushTokenUpdatedAt: body.pushToken ? now : existing.pushTokenUpdatedAt,
          notificationPermissionStatus: notificationPermissionStatus ?? existing.notificationPermissionStatus,
          notificationPermissionCheckedAt: notificationPermissionStatus
            ? now
            : existing.notificationPermissionCheckedAt,
          lastSeenAt: now
        }
      })

      return updated
    }
  )

  app.get(
    "/",
    {
      preHandler: [app.authenticate]
    },
    async (request, reply) => {
      if (!request.authUser) {
        return reply.status(401).send({ message: "Unauthorized" })
      }

      return prisma.userDevice.findMany({
        where: { userId: request.authUser.userId },
        orderBy: { lastSeenAt: "desc" }
      })
    }
  )

  app.delete(
    "/:id",
    {
      preHandler: [app.authenticate]
    },
    async (request, reply) => {
      if (!request.authUser) {
        return reply.status(401).send({ message: "Unauthorized" })
      }

      const { id } = request.params as { id: string }
      const userDevice = await prisma.userDevice.findUnique({ where: { id } })
      if (!userDevice || userDevice.userId !== request.authUser.userId) {
        return reply.status(404).send({ message: "User device not found" })
      }

      await prisma.userDevice.delete({ where: { id } })
      return { ok: true }
    }
  )
}

export default userDeviceRoutes

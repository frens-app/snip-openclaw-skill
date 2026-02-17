import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from "fastify"
import { AuthService, DevicePlatform, prisma } from "@snip/db"
import { config } from "../../config.js"
import {
  generateJti,
  generateRefreshToken,
  generateRefreshTokenFamilyId,
  hashRefreshToken
} from "../../lib/tokenGen.js"
import { verifyAppleIdToken, verifyGoogleIdToken } from "../../services/oidc.service.js"

function normalizeName(name?: string): string | null {
  const trimmed = name?.trim()
  return trimmed ? trimmed : null
}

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

function buildRefreshToken(familyId: string): string {
  return `${familyId}.${generateRefreshToken()}`
}

function parseRefreshTokenFamilyId(refreshToken: string): string | null {
  const [familyId] = refreshToken.split(".")
  if (!familyId || !/^[0-9a-fA-F-]{36}$/.test(familyId)) {
    return null
  }

  return familyId
}

async function issueAccessToken(
  app: { jwt: { sign: (payload: object, options: { expiresIn: number }) => string } },
  input: { userId: string; email: string; sessionId: string; userDeviceId: string }
) {
  const jti = generateJti()
  const token = app.jwt.sign(
    {
      uid: input.userId,
      email: input.email,
      sid: input.sessionId,
      did: input.userDeviceId,
      jti
    },
    {
      expiresIn: config.accessTokenTtlSeconds
    }
  )

  return { token, jti }
}

async function upsertIdentityUser(input: {
  authService: AuthService
  subject: string
  email?: string
  name?: string
}) {
  const existingIdentity = await prisma.authIdentity.findUnique({
    where: {
      authService_subject: {
        authService: input.authService,
        subject: input.subject
      }
    },
    include: {
      user: true
    }
  })

  if (existingIdentity) {
    const desiredName = normalizeName(input.name)

    if (desiredName && existingIdentity.user.name !== desiredName) {
      await prisma.user.update({
        where: { id: existingIdentity.user.id },
        data: {
          name: desiredName
        }
      })
    }

    return {
      id: existingIdentity.user.id,
      email: existingIdentity.user.email,
      name: desiredName ?? existingIdentity.user.name
    }
  }

  if (!input.email) {
    throw new Error("No email present in identity token")
  }

  const existingUser = await prisma.user.findUnique({
    where: { email: input.email }
  })

  if (existingUser) {
    await prisma.authIdentity.create({
      data: {
        userId: existingUser.id,
        authService: input.authService,
        subject: input.subject,
        email: input.email
      }
    })

    const desiredName = normalizeName(input.name)
    if (desiredName && existingUser.name !== desiredName) {
      const updated = await prisma.user.update({
        where: { id: existingUser.id },
        data: {
          name: desiredName
        }
      })
      return {
        id: updated.id,
        email: updated.email,
        name: updated.name
      }
    }

    return {
      id: existingUser.id,
      email: existingUser.email,
      name: existingUser.name
    }
  }

  const user = await prisma.user.create({
    data: {
      email: input.email,
      name: normalizeName(input.name)
    }
  })

  await prisma.authIdentity.create({
    data: {
      userId: user.id,
      authService: input.authService,
      subject: input.subject,
      email: input.email
    }
  })

  return {
    id: user.id,
    email: user.email,
    name: user.name
  }
}

async function upsertUserDevice(input: {
  userId: string
  installId: string
  platform: DevicePlatform
  name?: string
  osVersion?: string
  appVersion?: string
  buildNumber?: string
  pushToken?: string
}) {
  const now = new Date()

  return prisma.userDevice.upsert({
    where: {
      userId_installId: {
        userId: input.userId,
        installId: input.installId
      }
    },
    update: {
      platform: input.platform,
      name: input.name?.trim() || null,
      osVersion: input.osVersion?.trim() || null,
      appVersion: input.appVersion?.trim() || null,
      buildNumber: input.buildNumber?.trim() || null,
      pushProvider: input.pushToken ? "APNS" : null,
      pushToken: input.pushToken?.trim() || null,
      pushTokenUpdatedAt: input.pushToken ? now : null,
      lastSeenAt: now
    },
    create: {
      userId: input.userId,
      installId: input.installId,
      platform: input.platform,
      name: input.name?.trim() || null,
      osVersion: input.osVersion?.trim() || null,
      appVersion: input.appVersion?.trim() || null,
      buildNumber: input.buildNumber?.trim() || null,
      pushProvider: input.pushToken ? "APNS" : null,
      pushToken: input.pushToken?.trim() || null,
      pushTokenUpdatedAt: input.pushToken ? now : null,
      lastSeenAt: now
    }
  })
}

const authRoutes: FastifyPluginAsync = async (app) => {
  app.post("/login", async (request: FastifyRequest, reply: FastifyReply) => {
    const body = (request.body ?? {}) as {
      authService?: "GOOGLE" | "APPLE"
      idToken?: string
      nonce?: string
      installId?: string
      device?: {
        platform?: string
        name?: string
        osVersion?: string
        appVersion?: string
        buildNumber?: string
        pushToken?: string
      }
    }

    if (!body.authService || !["GOOGLE", "APPLE"].includes(body.authService)) {
      return reply.status(400).send({ message: "authService must be GOOGLE or APPLE" })
    }

    if (!body.idToken) {
      return reply.status(400).send({ message: "idToken is required" })
    }

    const installId = body.installId?.trim()
    if (!installId) {
      return reply.status(400).send({ message: "installId is required" })
    }

    const platform = parsePlatform(body.device?.platform)
    if (!platform) {
      return reply.status(400).send({ message: "device.platform is required and must be IOS|ANDROID|MACOS|WEB" })
    }

    try {
      const identity =
        body.authService === "GOOGLE"
          ? await verifyGoogleIdToken(body.idToken)
          : await verifyAppleIdToken(body.idToken)

      if (
        body.authService === "APPLE" &&
        body.nonce &&
        identity.nonce &&
        body.nonce !== identity.nonce
      ) {
        return reply.status(401).send({ message: "Invalid Apple token nonce" })
      }

      const user = await upsertIdentityUser({
        authService: body.authService,
        subject: identity.subject,
        ...(identity.email ? { email: identity.email } : {}),
        ...(identity.name ? { name: identity.name } : {})
      })

      const userDevice = await upsertUserDevice({
        userId: user.id,
        installId,
        platform,
        ...(body.device?.name ? { name: body.device.name } : {}),
        ...(body.device?.osVersion ? { osVersion: body.device.osVersion } : {}),
        ...(body.device?.appVersion ? { appVersion: body.device.appVersion } : {}),
        ...(body.device?.buildNumber ? { buildNumber: body.device.buildNumber } : {}),
        ...(body.device?.pushToken ? { pushToken: body.device.pushToken } : {})
      })

      const familyId = generateRefreshTokenFamilyId()
      const refreshToken = buildRefreshToken(familyId)
      const refreshTokenHash = hashRefreshToken(refreshToken, config.refreshTokenPepper)
      const now = Date.now()
      const expiresAt = new Date(now + config.accessTokenTtlSeconds * 1000)
      const refreshExpiresAt = new Date(now + config.refreshTokenTtlSeconds * 1000)

      const session = await prisma.authSession.create({
        data: {
          userId: user.id,
          userDeviceId: userDevice.id,
          refreshTokenHash,
          refreshTokenFamilyId: familyId,
          expiresAt,
          refreshExpiresAt,
          revokedAt: null,
          revokeReason: null,
          lastUsedAt: new Date(now)
        }
      })

      const accessIssued = await issueAccessToken(app, {
        userId: user.id,
        email: user.email,
        sessionId: session.id,
        userDeviceId: userDevice.id
      })

      await prisma.authSession.update({
        where: { id: session.id },
        data: {
          currentAccessJti: accessIssued.jti,
          expiresAt
        }
      })

      return {
        accessToken: accessIssued.token,
        accessTokenExpiresAt: expiresAt.toISOString(),
        refreshToken,
        refreshTokenExpiresAt: refreshExpiresAt.toISOString(),
        sessionId: session.id,
        userDeviceId: userDevice.id,
        user: {
          id: user.id,
          email: user.email,
          name: user.name
        }
      }
    } catch (error) {
      app.log.warn({ err: error }, "Auth login failed")
      return reply.status(401).send({ message: error instanceof Error ? error.message : "Unauthorized" })
    }
  })

  app.post("/refresh", async (request, reply) => {
    const body = (request.body ?? {}) as { refreshToken?: string }
    if (!body.refreshToken) {
      return reply.status(400).send({ message: "refreshToken is required" })
    }

    const refreshTokenHash = hashRefreshToken(body.refreshToken, config.refreshTokenPepper)

    const session = await prisma.authSession.findFirst({
      where: {
        refreshTokenHash,
        revokedAt: null
      },
      include: {
        user: true,
        userDevice: true
      }
    })

    if (!session) {
      const familyId = parseRefreshTokenFamilyId(body.refreshToken)
      if (familyId) {
        await prisma.authSession.updateMany({
          where: {
            refreshTokenFamilyId: familyId,
            revokedAt: null
          },
          data: {
            revokedAt: new Date(),
            revokeReason: "refresh_reuse_detected"
          }
        })
      }

      return reply.status(401).send({ message: "Invalid refresh token" })
    }

    if (session.refreshExpiresAt <= new Date()) {
      await prisma.authSession.update({
        where: { id: session.id },
        data: {
          revokedAt: new Date(),
          revokeReason: "refresh_expired"
        }
      })
      return reply.status(401).send({ message: "Refresh token expired" })
    }

    const now = Date.now()
    const absoluteRefreshExpiry = new Date(
      session.createdAt.getTime() + config.refreshTokenAbsoluteTtlSeconds * 1000
    )
    const rollingRefreshExpiry = new Date(now + config.refreshTokenTtlSeconds * 1000)
    const refreshExpiresAt =
      absoluteRefreshExpiry.getTime() < rollingRefreshExpiry.getTime()
        ? absoluteRefreshExpiry
        : rollingRefreshExpiry

    if (refreshExpiresAt <= new Date()) {
      await prisma.authSession.update({
        where: { id: session.id },
        data: {
          revokedAt: new Date(),
          revokeReason: "refresh_absolute_expired"
        }
      })
      return reply.status(401).send({ message: "Session expired" })
    }

    const nextRefreshToken = buildRefreshToken(session.refreshTokenFamilyId)
    const nextRefreshTokenHash = hashRefreshToken(nextRefreshToken, config.refreshTokenPepper)
    const accessExpiresAt = new Date(now + config.accessTokenTtlSeconds * 1000)

    const accessIssued = await issueAccessToken(app, {
      userId: session.user.id,
      email: session.user.email,
      sessionId: session.id,
      userDeviceId: session.userDevice.id
    })

    await prisma.authSession.update({
      where: { id: session.id },
      data: {
        refreshTokenHash: nextRefreshTokenHash,
        refreshExpiresAt,
        currentAccessJti: accessIssued.jti,
        expiresAt: accessExpiresAt,
        lastUsedAt: new Date(now)
      }
    })

    return {
      accessToken: accessIssued.token,
      accessTokenExpiresAt: accessExpiresAt.toISOString(),
      refreshToken: nextRefreshToken,
      refreshTokenExpiresAt: refreshExpiresAt.toISOString(),
      sessionId: session.id,
      userDeviceId: session.userDevice.id,
      user: {
        id: session.user.id,
        email: session.user.email,
        name: session.user.name
      }
    }
  })

  app.post(
    "/logout",
    {
      preHandler: [app.authenticate]
    },
    async (request, reply) => {
      if (!request.authUser) {
        return reply.status(401).send({ message: "Unauthorized" })
      }

      await prisma.authSession.updateMany({
        where: {
          id: request.authUser.sessionId,
          userId: request.authUser.userId,
          revokedAt: null
        },
        data: {
          revokedAt: new Date(),
          revokeReason: "logout"
        }
      })

      return { ok: true }
    }
  )

  app.post(
    "/logout-all",
    {
      preHandler: [app.authenticate]
    },
    async (request, reply) => {
      if (!request.authUser) {
        return reply.status(401).send({ message: "Unauthorized" })
      }

      await prisma.authSession.updateMany({
        where: {
          userId: request.authUser.userId,
          revokedAt: null
        },
        data: {
          revokedAt: new Date(),
          revokeReason: "logout_all"
        }
      })

      return { ok: true }
    }
  )

  app.get(
    "/me",
    {
      preHandler: [app.authenticate]
    },
    async (request, reply) => {
      if (!request.authUser) {
        return reply.status(401).send({ message: "Unauthorized" })
      }

      const user = await prisma.user.findUnique({
        where: { id: request.authUser.userId }
      })

      if (!user) {
        return reply.status(404).send({ message: "User not found" })
      }

      const session = await prisma.authSession.findUnique({
        where: { id: request.authUser.sessionId },
        include: {
          userDevice: true
        }
      })

      return {
        id: user.id,
        email: user.email,
        name: user.name,
        createdAt: user.createdAt,
        session: session
          ? {
              id: session.id,
              userDeviceId: session.userDeviceId,
              installId: session.userDevice.installId,
              expiresAt: session.expiresAt,
              refreshExpiresAt: session.refreshExpiresAt,
              lastUsedAt: session.lastUsedAt
            }
          : null
      }
    }
  )
}

export default authRoutes

import type { FastifyPluginAsync } from "fastify"
import { prisma } from "@snip/db"
import { encryptionService } from "../../services/encryption.service.js"
import { buildAuthorizationUrl, exchangeCodeForTokens } from "../../services/oauth.service.js"

function asPrismaBytes(value: Buffer): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(value)
}

const connectionRoutes: FastifyPluginAsync = async (app) => {
  app.get(
    "/",
    {
      preHandler: [app.authenticate]
    },
    async (request, reply) => {
      if (!request.authUser) {
        return reply.status(401).send({ message: "Unauthorized" })
      }

      const connections = await prisma.userApiConnection.findMany({
        where: {
          userId: request.authUser.userId
        },
        include: {
          api: true
        },
        orderBy: {
          createdAt: "desc"
        }
      })

      return connections.map((connection) => ({
        id: connection.id,
        apiId: connection.apiId,
        apiSlug: connection.api.slug,
        apiName: connection.api.name,
        apiIconUrl: connection.api.iconUrl,
        scopes: connection.scopes,
        isActive: connection.isActive,
        revokedAt: connection.revokedAt,
        userContext: connection.userContext,
        createdAt: connection.createdAt,
        updatedAt: connection.updatedAt,
        tokenExpiresAt: connection.tokenExpiresAt
      }))
    }
  )

  app.post(
    "/:apiSlug/initiate",
    {
      preHandler: [app.authenticate]
    },
    async (request, reply) => {
      if (!request.authUser) {
        return reply.status(401).send({ message: "Unauthorized" })
      }

      const { apiSlug } = request.params as { apiSlug: string }
      const body = (request.body ?? {}) as { returnTo?: string }
      const returnTo =
        typeof body.returnTo === "string" && body.returnTo.startsWith("snip://")
          ? body.returnTo
          : undefined
      const api = await prisma.api.findUnique({ where: { slug: apiSlug } })

      if (!api) {
        return reply.status(404).send({ message: "API not found" })
      }

      if (api.authType !== "oauth2") {
        return reply.status(400).send({ message: "This API does not use OAuth2" })
      }

      const state = app.jwt.sign(
        {
          userId: request.authUser.userId,
          apiSlug,
          returnTo
        },
        {
          expiresIn: "10m"
        }
      )

      const authorizationUrl = buildAuthorizationUrl(api, state)
      return {
        authorizationUrl,
        state
      }
    }
  )

  app.post(
    "/:apiSlug/device-permission",
    {
      preHandler: [app.authenticate]
    },
    async (request, reply) => {
      if (!request.authUser) {
        return reply.status(401).send({ message: "Unauthorized" })
      }

      const { apiSlug } = request.params as { apiSlug: string }
      const body = (request.body ?? {}) as { granted?: boolean }
      if (!body.granted) {
        return reply.status(400).send({ message: "Device permission was not granted" })
      }

      const api = await prisma.api.findUnique({ where: { slug: apiSlug } })
      if (!api) {
        return reply.status(404).send({ message: "API not found" })
      }

      if (api.defaultAuthorityMode !== "DEVICE_PERMISSION") {
        return reply.status(400).send({ message: "This API does not use device permissions" })
      }

      const encryptedToken = encryptionService.encrypt("device_permission_granted")

      const connection = await prisma.userApiConnection.upsert({
        where: {
          userId_apiId: {
            userId: request.authUser.userId,
            apiId: api.id
          }
        },
        update: {
          encryptedToken: asPrismaBytes(encryptedToken.encrypted),
          encryptedRefresh: null,
          tokenIv: asPrismaBytes(encryptedToken.iv),
          tokenExpiresAt: null,
          scopes: ["device_permission:granted"],
          isActive: true,
          revokedAt: null
        },
        create: {
          userId: request.authUser.userId,
          apiId: api.id,
          encryptedToken: asPrismaBytes(encryptedToken.encrypted),
          encryptedRefresh: null,
          tokenIv: asPrismaBytes(encryptedToken.iv),
          tokenExpiresAt: null,
          scopes: ["device_permission:granted"],
          isActive: true,
          revokedAt: null
        }
      })

      return {
        id: connection.id,
        apiId: connection.apiId,
        apiSlug: api.slug,
        apiName: api.name,
        apiIconUrl: api.iconUrl,
        scopes: connection.scopes,
        isActive: connection.isActive,
        revokedAt: connection.revokedAt,
        userContext: connection.userContext,
        createdAt: connection.createdAt,
        updatedAt: connection.updatedAt,
        tokenExpiresAt: connection.tokenExpiresAt
      }
    }
  )

  app.get("/callback", async (request, reply) => {
    const query = request.query as {
      code?: string
      state?: string
      error?: string
    }

    if (query.error) {
      return reply.status(400).send({ message: `OAuth error: ${query.error}` })
    }

    if (!query.code || !query.state) {
      return reply.status(400).send({ message: "Missing OAuth code or state" })
    }

    let statePayload: { userId: string; apiSlug: string; returnTo?: string }
    try {
      statePayload = app.jwt.verify<{ userId: string; apiSlug: string; returnTo?: string }>(query.state)
    } catch {
      return reply.status(400).send({ message: "Invalid OAuth state" })
    }

    const api = await prisma.api.findUnique({ where: { slug: statePayload.apiSlug } })
    if (!api) {
      return reply.status(404).send({ message: "API not found" })
    }

    const tokenResponse = await exchangeCodeForTokens(api, query.code)

    const encryptedToken = encryptionService.encrypt(tokenResponse.access_token)
    const encryptedRefresh = tokenResponse.refresh_token
      ? encryptionService.encrypt(tokenResponse.refresh_token)
      : null
    const encodedRefresh = encryptedRefresh
      ? Buffer.concat([encryptedRefresh.iv, encryptedRefresh.encrypted])
      : null

    const oauthConfig = api.oauthConfig as { scopes?: string[] } | null
    const scopes = tokenResponse.scope?.split(" ") ?? oauthConfig?.scopes ?? []
    const tokenExpiresAt = tokenResponse.expires_in
      ? new Date(Date.now() + tokenResponse.expires_in * 1000)
      : null

    const connection = await prisma.userApiConnection.upsert({
      where: {
        userId_apiId: {
          userId: statePayload.userId,
          apiId: api.id
        }
      },
      update: {
        encryptedToken: asPrismaBytes(encryptedToken.encrypted),
        encryptedRefresh: encodedRefresh ? asPrismaBytes(encodedRefresh) : null,
        tokenIv: asPrismaBytes(encryptedToken.iv),
        tokenExpiresAt,
        scopes,
        isActive: true,
        revokedAt: null
      },
      create: {
        userId: statePayload.userId,
        apiId: api.id,
        encryptedToken: asPrismaBytes(encryptedToken.encrypted),
        encryptedRefresh: encodedRefresh ? asPrismaBytes(encodedRefresh) : null,
        tokenIv: asPrismaBytes(encryptedToken.iv),
        tokenExpiresAt,
        scopes,
        isActive: true,
        revokedAt: null
      }
    })

    if (statePayload.returnTo) {
      const redirectUrl = new URL(statePayload.returnTo)
      redirectUrl.searchParams.set("ok", "true")
      redirectUrl.searchParams.set("connectionId", connection.id)
      redirectUrl.searchParams.set("apiSlug", api.slug)
      return reply.redirect(redirectUrl.toString())
    }

    return {
      ok: true,
      connectionId: connection.id,
      apiSlug: api.slug
    }
  })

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
      const connection = await prisma.userApiConnection.findUnique({
        where: { id }
      })

      if (!connection || connection.userId !== request.authUser.userId) {
        return reply.status(404).send({ message: "Connection not found" })
      }

      await prisma.userApiConnection.update({
        where: { id },
        data: {
          isActive: false,
          revokedAt: new Date()
        }
      })
      return { ok: true }
    }
  )

  app.put(
    "/:id/context",
    {
      preHandler: [app.authenticate]
    },
    async (request, reply) => {
      if (!request.authUser) {
        return reply.status(401).send({ message: "Unauthorized" })
      }

      const { id } = request.params as { id: string }
      const body = request.body as { userContext?: string }

      const connection = await prisma.userApiConnection.findUnique({
        where: { id }
      })

      if (!connection || connection.userId !== request.authUser.userId) {
        return reply.status(404).send({ message: "Connection not found" })
      }

      const updated = await prisma.userApiConnection.update({
        where: { id },
        data: {
          userContext: body.userContext?.trim() || null
        }
      })

      return updated
    }
  )
}

export default connectionRoutes

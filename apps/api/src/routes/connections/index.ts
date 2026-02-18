import type { FastifyPluginAsync } from "fastify"
import { prisma } from "@snip/db"
import { encryptionService } from "../../services/encryption.service.js"
import {
  buildGoogleAuthorizationUrl,
  exchangeGoogleCodeForTokens,
  extractGoogleExternalAccountRefFromIdToken,
  fetchGoogleExternalAccountRefFromAccessToken,
  GoogleOAuthError
} from "../../services/google/google-oauth-client.js"
import { RevokeConnectionError, revokeConnection } from "../../services/connections/revoke-connection.service.js"

function asPrismaBytes(value: Buffer): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(value)
}

function serializeConnection(connection: {
  id: string
  apiId: string
  api: {
    slug: string
    name: string
    iconUrl: string | null
  }
  scopes: string[]
  status: string
  revokedAt: Date | null
  disabledAt: Date | null
  disabledReasonCode: string | null
  disabledReason: string | null
  userContext: string | null
  externalAccountRef: string | null
  lastRefreshedAt: Date | null
  refreshFailCount: number
  lastRefreshError: string | null
  accessTokenExpiresAt: Date | null
  createdAt: Date
  updatedAt: Date
}) {
  return {
    id: connection.id,
    apiId: connection.apiId,
    apiSlug: connection.api.slug,
    apiName: connection.api.name,
    apiIconUrl: connection.api.iconUrl,
    scopes: connection.scopes,
    status: connection.status,
    revokedAt: connection.revokedAt,
    disabledAt: connection.disabledAt,
    disabledReasonCode: connection.disabledReasonCode,
    disabledReason: connection.disabledReason,
    userContext: connection.userContext,
    externalAccountRef: connection.externalAccountRef,
    lastRefreshedAt: connection.lastRefreshedAt,
    refreshFailCount: connection.refreshFailCount,
    lastRefreshError: connection.lastRefreshError,
    accessTokenExpiresAt: connection.accessTokenExpiresAt,
    createdAt: connection.createdAt,
    updatedAt: connection.updatedAt
  }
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

      return connections.map(serializeConnection)
    }
  )

  app.get(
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
        where: { id },
        include: {
          api: true
        }
      })

      if (!connection || connection.userId !== request.authUser.userId) {
        return reply.status(404).send({ message: "Connection not found" })
      }

      return serializeConnection(connection)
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

      if (api.defaultAuthorityMode !== "OAUTH2") {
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

      const existingConnection = await prisma.userApiConnection.findUnique({
        where: {
          userId_apiId: {
            userId: request.authUser.userId,
            apiId: api.id
          }
        },
        select: {
          encryptedRefreshToken: true,
          refreshTokenIv: true
        }
      })

      const forceConsentPrompt =
        api.slug.startsWith("google") &&
        (!existingConnection?.encryptedRefreshToken || !existingConnection.refreshTokenIv)

      const authorizationUrl = buildGoogleAuthorizationUrl(api, state, {
        forceConsentPrompt
      })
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
      const body = (request.body ?? {}) as { granted?: boolean; canBackgroundExecute?: boolean }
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
      const now = new Date()

      const connection = await prisma.userApiConnection.upsert({
        where: {
          userId_apiId: {
            userId: request.authUser.userId,
            apiId: api.id
          }
        },
        update: {
          encryptedAccessToken: asPrismaBytes(encryptedToken.encrypted),
          accessTokenIv: asPrismaBytes(encryptedToken.iv),
          accessTokenExpiresAt: null,
          encryptedRefreshToken: null,
          refreshTokenIv: null,
          refreshTokenExpiresAt: null,
          scopes: ["device_permission:granted"],
          status: "ACTIVE",
          revokedAt: null,
          lastRefreshedAt: now,
          refreshFailCount: 0,
          lastRefreshError: null,
          disabledAt: null,
          disabledReason: null,
          disabledReasonCode: null
        },
        create: {
          userId: request.authUser.userId,
          apiId: api.id,
          encryptedAccessToken: asPrismaBytes(encryptedToken.encrypted),
          accessTokenIv: asPrismaBytes(encryptedToken.iv),
          accessTokenExpiresAt: null,
          encryptedRefreshToken: null,
          refreshTokenIv: null,
          refreshTokenExpiresAt: null,
          scopes: ["device_permission:granted"],
          status: "ACTIVE",
          revokedAt: null,
          lastRefreshedAt: now,
          refreshFailCount: 0,
          lastRefreshError: null
        }
      })

      await prisma.userApiConnectionDeviceState.upsert({
        where: {
          userApiConnectionId_userDeviceId: {
            userApiConnectionId: connection.id,
            userDeviceId: request.authUser.userDeviceId
          }
        },
        update: {
          permissionStatus: "GRANTED",
          canBackgroundExecute: body.canBackgroundExecute ?? true,
          grantedAt: now,
          lastCheckedAt: now,
          details: {
            source: "device_permission_route"
          }
        },
        create: {
          userApiConnectionId: connection.id,
          userDeviceId: request.authUser.userDeviceId,
          permissionStatus: "GRANTED",
          canBackgroundExecute: body.canBackgroundExecute ?? true,
          grantedAt: now,
          lastCheckedAt: now,
          details: {
            source: "device_permission_route"
          }
        }
      })

      await prisma.userApiConnectionEvent.create({
        data: {
          userApiConnectionId: connection.id,
          eventType: "CONNECTED",
          message: "Device permission granted",
          metadata: {
            userDeviceId: request.authUser.userDeviceId,
            apiSlug
          }
        }
      })

      return {
        id: connection.id,
        apiId: connection.apiId,
        apiSlug: api.slug,
        apiName: api.name,
        apiIconUrl: api.iconUrl,
        scopes: connection.scopes,
        status: connection.status,
        revokedAt: connection.revokedAt,
        userContext: connection.userContext,
        createdAt: connection.createdAt,
        updatedAt: connection.updatedAt,
        accessTokenExpiresAt: connection.accessTokenExpiresAt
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

    const existingConnection = await prisma.userApiConnection.findUnique({
      where: {
        userId_apiId: {
          userId: statePayload.userId,
          apiId: api.id
        }
      }
    })

    try {
      const tokenResponse = await exchangeGoogleCodeForTokens(api, query.code)

      if (
        api.slug.startsWith("google") &&
        !tokenResponse.refresh_token &&
        (!existingConnection?.encryptedRefreshToken || !existingConnection.refreshTokenIv)
      ) {
        request.log.warn(
          {
            apiSlug: api.slug,
            userId: statePayload.userId
          },
          "OAuth callback missing Google refresh_token with no existing refresh token on file"
        )
        return reply.status(502).send({
          message: "Google OAuth did not return a refresh token. Reconnect and grant consent again."
        })
      }

      const encryptedAccess = encryptionService.encrypt(tokenResponse.access_token)
      const encryptedRefresh = tokenResponse.refresh_token
        ? encryptionService.encrypt(tokenResponse.refresh_token)
        : null
      const refreshTokenToStore = encryptedRefresh
        ? asPrismaBytes(encryptedRefresh.encrypted)
        : (existingConnection?.encryptedRefreshToken ?? null)
      const refreshTokenIvToStore = encryptedRefresh
        ? asPrismaBytes(encryptedRefresh.iv)
        : (existingConnection?.refreshTokenIv ?? null)

      const oauthConfig = api.oauthConfig as { scopes?: string[] } | null
      const scopes = tokenResponse.scope?.split(" ").filter(Boolean) ?? oauthConfig?.scopes ?? []
      const accessTokenExpiresAt = tokenResponse.expires_in
        ? new Date(Date.now() + tokenResponse.expires_in * 1000)
        : null
      let externalAccountRef = existingConnection?.externalAccountRef ?? null
      if (api.slug.startsWith("google")) {
        const fromIdToken = extractGoogleExternalAccountRefFromIdToken(tokenResponse.id_token)
        if (fromIdToken) {
          externalAccountRef = fromIdToken
        } else {
          const fromAccessToken = await fetchGoogleExternalAccountRefFromAccessToken(
            tokenResponse.access_token
          )
          if (fromAccessToken) {
            externalAccountRef = fromAccessToken
          }
        }
      }

      const connection = await prisma.userApiConnection.upsert({
        where: {
          userId_apiId: {
            userId: statePayload.userId,
            apiId: api.id
          }
        },
        update: {
          externalAccountRef,
          encryptedAccessToken: asPrismaBytes(encryptedAccess.encrypted),
          accessTokenIv: asPrismaBytes(encryptedAccess.iv),
          accessTokenExpiresAt,
          encryptedRefreshToken: refreshTokenToStore,
          refreshTokenIv: refreshTokenIvToStore,
          refreshTokenExpiresAt: null,
          scopes,
          status: "ACTIVE",
          revokedAt: null,
          lastRefreshedAt: new Date(),
          refreshFailCount: 0,
          lastRefreshError: null,
          disabledAt: null,
          disabledReason: null,
          disabledReasonCode: null,
          credentialVersion: {
            increment: 1
          }
        },
        create: {
          userId: statePayload.userId,
          apiId: api.id,
          externalAccountRef,
          encryptedAccessToken: asPrismaBytes(encryptedAccess.encrypted),
          accessTokenIv: asPrismaBytes(encryptedAccess.iv),
          accessTokenExpiresAt,
          encryptedRefreshToken: refreshTokenToStore,
          refreshTokenIv: refreshTokenIvToStore,
          refreshTokenExpiresAt: null,
          scopes,
          status: "ACTIVE",
          revokedAt: null,
          lastRefreshedAt: new Date(),
          refreshFailCount: 0,
          lastRefreshError: null
        }
      })

      await prisma.userApiConnectionEvent.create({
        data: {
          userApiConnectionId: connection.id,
          eventType: "CONNECTED",
          message: "OAuth connection established",
          metadata: {
            apiSlug: api.slug,
            scopes
          }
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
    } catch (error) {
      if (statePayload.returnTo) {
        const redirectUrl = new URL(statePayload.returnTo)
        redirectUrl.searchParams.set("ok", "false")
        if (error instanceof GoogleOAuthError) {
          redirectUrl.searchParams.set("error", "Token exchange failed")
        } else {
          redirectUrl.searchParams.set("error", "OAuth callback failed")
        }
        return reply.redirect(redirectUrl.toString())
      }

      if (error instanceof GoogleOAuthError) {
        request.log.warn(
          { apiSlug: api.slug, status: error.status, responseText: error.responseText },
          "OAuth token exchange failed"
        )
        return reply.status(502).send({ message: "OAuth token exchange failed" })
      }

      throw error
    }
  })

  app.post(
    "/:id/revoke",
    {
      preHandler: [app.authenticate]
    },
    async (request, reply) => {
      if (!request.authUser) {
        return reply.status(401).send({ message: "Unauthorized" })
      }

      const { id } = request.params as { id: string }
      try {
        await revokeConnection({
          connectionId: id,
          userId: request.authUser.userId
        })
        return { ok: true }
      } catch (error) {
        if (error instanceof RevokeConnectionError) {
          if (error.code === "NOT_FOUND") {
            return reply.status(404).send({ message: "Connection not found" })
          }

          if (error.code === "UPSTREAM_REVOKE_FAILED") {
            request.log.warn(
              {
                userId: request.authUser.userId,
                connectionId: id,
                upstreamStatus: error.upstreamStatus ?? null,
                upstreamResponseText: error.upstreamResponseText?.slice(0, 2000) ?? null
              },
              "Google revoke failed during connection revoke"
            )
            return reply.status(502).send({ message: error.message })
          }
        }

        throw error
      }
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

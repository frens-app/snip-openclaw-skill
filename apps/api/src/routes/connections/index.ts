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
  api: {
    slug: string
    name: string
    iconUrl: string | null
    defaultAuthorityMode: "OAUTH2" | "DEVICE_PERMISSION"
  }
  scopes: string[]
  status: string
  revokedAt: Date | null
  disabledAt: Date | null
  disabledReasonCode: string | null
  disabledReason: string | null
  userContext: string | null
  externalAccountRef: string | null
  credential: {
    credentialType: "OAUTH2" | "BEARER_TOKEN"
    status: "ACTIVE" | "NEEDS_REAUTH" | "ERROR"
    needsReauthSince: Date | null
    expiresAt: Date | null
    lastRefreshedAt: Date | null
    refreshFailCount: number
    lastRefreshError: string | null
    accessTokenExpiresAt: Date | null
  } | null
  userDeviceStates: Array<{
    userDeviceId: string
    permissionStatus: "UNKNOWN" | "GRANTED" | "DENIED"
  }>
  createdAt: Date
  updatedAt: Date
}, currentUserDeviceId: string) {
  const credential = connection.credential
  const devicePermission =
    connection.api.defaultAuthorityMode === "DEVICE_PERMISSION"
      ? {
          isGrantedOnCurrentDevice: connection.userDeviceStates.some(
            (state) => state.userDeviceId === currentUserDeviceId && state.permissionStatus === "GRANTED"
          ),
          hasGrantedOnOtherDevices: connection.userDeviceStates.some(
            (state) => state.userDeviceId !== currentUserDeviceId && state.permissionStatus === "GRANTED"
          )
        }
      : null

  return {
    id: connection.id,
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
    authorityMode: connection.api.defaultAuthorityMode,
    devicePermission,
    lastRefreshedAt: credential?.lastRefreshedAt ?? null,
    refreshFailCount: credential?.refreshFailCount ?? null,
    lastRefreshError: credential?.lastRefreshError ?? null,
    accessTokenExpiresAt: credential?.accessTokenExpiresAt ?? null,
    credentialType: credential?.credentialType ?? null,
    credentialStatus: credential?.status ?? null,
    credentialNeedsReauthSince: credential?.needsReauthSince ?? null,
    credentialExpiresAt: credential?.expiresAt ?? null,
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
      const authUser = request.authUser
      if (!authUser) {
        return reply.status(401).send({ message: "Unauthorized" })
      }

      const connections = await prisma.userApiConnection.findMany({
        where: {
          userId: authUser.userId
        },
        include: {
          api: true,
          credential: true,
          userDeviceStates: {
            select: {
              userDeviceId: true,
              permissionStatus: true
            }
          }
        },
        orderBy: {
          createdAt: "desc"
        }
      })

      return connections.map((connection) => serializeConnection(connection, authUser.userDeviceId))
    }
  )

  app.get(
    "/:id",
    {
      preHandler: [app.authenticate]
    },
    async (request, reply) => {
      const authUser = request.authUser
      if (!authUser) {
        return reply.status(401).send({ message: "Unauthorized" })
      }

      const { id } = request.params as { id: string }
      const connection = await prisma.userApiConnection.findUnique({
        where: { id },
        include: {
          api: true,
          credential: true,
          userDeviceStates: {
            select: {
              userDeviceId: true,
              permissionStatus: true
            }
          }
        }
      })

      if (!connection || connection.userId !== authUser.userId) {
        return reply.status(404).send({ message: "Connection not found" })
      }

      return serializeConnection(connection, authUser.userDeviceId)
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
          userId_apiSlug: {
            userId: request.authUser.userId,
            apiSlug: api.slug
          }
        },
        select: {
          credential: {
            select: {
              encryptedRefreshToken: true,
              refreshTokenIv: true
            }
          }
        }
      })

      const forceConsentPrompt =
        api.slug.startsWith("google") &&
        (!existingConnection?.credential?.encryptedRefreshToken || !existingConnection.credential.refreshTokenIv)

      let authorizationUrl: string
      try {
        authorizationUrl = buildGoogleAuthorizationUrl(api, state, {
          forceConsentPrompt
        })
      } catch (error) {
        request.log.warn(
          {
            apiSlug: api.slug,
            error: error instanceof Error ? error.message : String(error)
          },
          "Failed to build Google authorization URL"
        )
        return reply.status(400).send({
          message: error instanceof Error ? error.message : "Failed to build OAuth authorization URL"
        })
      }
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

      const now = new Date()

      const connection = await prisma.userApiConnection.upsert({
        where: {
          userId_apiSlug: {
            userId: request.authUser.userId,
            apiSlug: api.slug
          }
        },
        update: {
          scopes: ["device_permission:granted"],
          status: "ACTIVE",
          revokedAt: null,
          disabledAt: null,
          disabledReason: null,
          disabledReasonCode: null
        },
        create: {
          userId: request.authUser.userId,
          apiSlug: api.slug,
          scopes: ["device_permission:granted"],
          status: "ACTIVE",
          revokedAt: null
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

      const refreshedConnection = await prisma.userApiConnection.findUnique({
        where: { id: connection.id },
        include: {
          api: true,
          credential: true,
          userDeviceStates: {
            select: {
              userDeviceId: true,
              permissionStatus: true
            }
          }
        }
      })

      if (!refreshedConnection) {
        return reply.status(500).send({ message: "Failed to load connection state" })
      }

      return serializeConnection(refreshedConnection, request.authUser.userDeviceId)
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
        userId_apiSlug: {
          userId: statePayload.userId,
          apiSlug: api.slug
        }
      },
      include: {
        credential: true
      }
    })

    try {
      const tokenResponse = await exchangeGoogleCodeForTokens(api, query.code)

      if (
        api.slug.startsWith("google") &&
        !tokenResponse.refresh_token &&
        (!existingConnection?.credential?.encryptedRefreshToken || !existingConnection.credential.refreshTokenIv)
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
        : (existingConnection?.credential?.encryptedRefreshToken ?? null)
      const refreshTokenIvToStore = encryptedRefresh
        ? asPrismaBytes(encryptedRefresh.iv)
        : (existingConnection?.credential?.refreshTokenIv ?? null)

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

      const now = new Date()
      const eventType = existingConnection ? "REAUTHORIZED" : "CONNECTED"
      const eventMessage = existingConnection ? "OAuth connection reauthorized" : "OAuth connection established"

      const connection = await prisma.userApiConnection.upsert({
        where: {
          userId_apiSlug: {
            userId: statePayload.userId,
            apiSlug: api.slug
          }
        },
        update: {
          externalAccountRef,
          scopes,
          status: "ACTIVE",
          revokedAt: null,
          disabledAt: null,
          disabledReason: null,
          disabledReasonCode: null,
          credential: {
            upsert: {
              update: {
                credentialType: "OAUTH2",
                encryptedAccessToken: asPrismaBytes(encryptedAccess.encrypted),
                accessTokenIv: asPrismaBytes(encryptedAccess.iv),
                accessTokenExpiresAt,
                encryptedRefreshToken: refreshTokenToStore,
                refreshTokenIv: refreshTokenIvToStore,
                refreshTokenExpiresAt: null,
                expiresAt: accessTokenExpiresAt,
                status: "ACTIVE",
                needsReauthSince: null,
                refreshFailCount: 0,
                lastRefreshError: null,
                lastRefreshedAt: now,
                credentialVersion: {
                  increment: 1
                }
              },
              create: {
                credentialType: "OAUTH2",
                encryptedAccessToken: asPrismaBytes(encryptedAccess.encrypted),
                accessTokenIv: asPrismaBytes(encryptedAccess.iv),
                accessTokenExpiresAt,
                encryptedRefreshToken: refreshTokenToStore,
                refreshTokenIv: refreshTokenIvToStore,
                refreshTokenExpiresAt: null,
                expiresAt: accessTokenExpiresAt,
                status: "ACTIVE",
                needsReauthSince: null,
                refreshFailCount: 0,
                lastRefreshError: null,
                lastRefreshedAt: now
              }
            }
          }
        },
        create: {
          userId: statePayload.userId,
          apiSlug: api.slug,
          externalAccountRef,
          scopes,
          status: "ACTIVE",
          revokedAt: null,
          credential: {
            create: {
              credentialType: "OAUTH2",
              encryptedAccessToken: asPrismaBytes(encryptedAccess.encrypted),
              accessTokenIv: asPrismaBytes(encryptedAccess.iv),
              accessTokenExpiresAt,
              encryptedRefreshToken: refreshTokenToStore,
              refreshTokenIv: refreshTokenIvToStore,
              refreshTokenExpiresAt: null,
              expiresAt: accessTokenExpiresAt,
              status: "ACTIVE",
              needsReauthSince: null,
              refreshFailCount: 0,
              lastRefreshError: null,
              lastRefreshedAt: now
            }
          }
        }
      })

      await prisma.userApiConnectionEvent.create({
        data: {
          userApiConnectionId: connection.id,
          eventType,
          message: eventMessage,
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

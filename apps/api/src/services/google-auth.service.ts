import type { Api, UserApiConnection } from "@snip/db"
import { prisma } from "@snip/db"
import { encryptionService } from "./encryption.service.js"
import { GoogleOAuthError, refreshGoogleAccessToken } from "./google/google-oauth-client.js"

const EXPIRY_SKEW_MS = 5 * 60 * 1000

function logGoogleAuthDebug(message: string, metadata: Record<string, unknown>) {
  console.warn("[google-auth-debug]", message, metadata)
}

type GoogleConnection = Pick<
  UserApiConnection,
  | "id"
  | "encryptedAccessToken"
  | "accessTokenIv"
  | "accessTokenExpiresAt"
  | "encryptedRefreshToken"
  | "refreshTokenIv"
  | "status"
>

interface AccessTokenResult {
  accessToken: string
  refreshed: boolean
  connectionIsUsable: boolean
  failureReason?:
    | "CONNECTION_NOT_ACTIVE"
    | "MISSING_REFRESH_TOKEN"
    | "INVALID_GRANT"
    | "REFRESH_FAILED"
}

function isExpiringSoon(expiresAt: Date | null): boolean {
  if (!expiresAt) {
    return false
  }

  return expiresAt.getTime() <= Date.now() + EXPIRY_SKEW_MS
}

function hasInvalidGrant(error: GoogleOAuthError): boolean {
  try {
    const payload = JSON.parse(error.responseText) as { error?: string }
    return payload.error === "invalid_grant"
  } catch {
    return false
  }
}

class GoogleAuthManager {
  private readonly refreshLocks = new Map<string, Promise<AccessTokenResult>>()

  async getValidAccessToken(connection: GoogleConnection, api: Api): Promise<AccessTokenResult> {
    if (connection.status !== "ACTIVE") {
      logGoogleAuthDebug("connection is not active", {
        connectionId: connection.id,
        status: connection.status,
        apiSlug: api.slug
      })

      return {
        accessToken: "",
        refreshed: false,
        connectionIsUsable: false,
        failureReason: "CONNECTION_NOT_ACTIVE"
      }
    }

    const hasRefresh = Boolean(connection.encryptedRefreshToken && connection.refreshTokenIv)
    const shouldRefresh = hasRefresh && isExpiringSoon(connection.accessTokenExpiresAt)

    logGoogleAuthDebug("evaluated token freshness", {
      connectionId: connection.id,
      apiSlug: api.slug,
      hasRefresh,
      accessTokenExpiresAt: connection.accessTokenExpiresAt?.toISOString() ?? null,
      shouldRefresh
    })

    if (!shouldRefresh) {
      return {
        accessToken: encryptionService.decrypt(
          Buffer.from(connection.encryptedAccessToken),
          Buffer.from(connection.accessTokenIv)
        ),
        refreshed: false,
        connectionIsUsable: true
      }
    }

    const refreshed = await this.refreshAccessTokenWithLock(connection, api)
    if (refreshed.connectionIsUsable) {
      logGoogleAuthDebug("refresh succeeded during proactive token check", {
        connectionId: connection.id,
        apiSlug: api.slug
      })
      return refreshed
    }

    logGoogleAuthDebug("refresh failed during proactive token check, using existing access token", {
      connectionId: connection.id,
      apiSlug: api.slug
    })

    return {
      accessToken: encryptionService.decrypt(
        Buffer.from(connection.encryptedAccessToken),
        Buffer.from(connection.accessTokenIv)
      ),
      refreshed: false,
      connectionIsUsable: true
    }
  }

  async refreshAndGetAccessToken(connection: GoogleConnection, api: Api): Promise<AccessTokenResult> {
    if (!connection.encryptedRefreshToken || !connection.refreshTokenIv) {
      logGoogleAuthDebug("cannot refresh because refresh token is missing", {
        connectionId: connection.id,
        apiSlug: api.slug
      })

      return {
        accessToken: "",
        refreshed: false,
        connectionIsUsable: false,
        failureReason: "MISSING_REFRESH_TOKEN"
      }
    }

    return this.refreshAccessTokenWithLock(connection, api)
  }

  private refreshAccessTokenWithLock(connection: GoogleConnection, api: Api): Promise<AccessTokenResult> {
    const existing = this.refreshLocks.get(connection.id)
    if (existing) {
      return existing
    }

    const pending = this.performRefresh(connection, api).finally(() => {
      this.refreshLocks.delete(connection.id)
    })

    this.refreshLocks.set(connection.id, pending)
    return pending
  }

  private async performRefresh(connection: GoogleConnection, api: Api): Promise<AccessTokenResult> {
    if (!connection.encryptedRefreshToken || !connection.refreshTokenIv) {
      return {
        accessToken: "",
        refreshed: false,
        connectionIsUsable: false,
        failureReason: "MISSING_REFRESH_TOKEN"
      }
    }

    const decryptedRefreshToken = encryptionService.decrypt(
      Buffer.from(connection.encryptedRefreshToken),
      Buffer.from(connection.refreshTokenIv)
    )

    try {
      const tokenResponse = await refreshGoogleAccessToken(api, decryptedRefreshToken)
      const encryptedAccess = encryptionService.encrypt(tokenResponse.access_token)

      const updateData: Parameters<typeof prisma.userApiConnection.update>[0]["data"] = {
        encryptedAccessToken: Uint8Array.from(encryptedAccess.encrypted),
        accessTokenIv: Uint8Array.from(encryptedAccess.iv),
        accessTokenExpiresAt: tokenResponse.expires_in
          ? new Date(Date.now() + tokenResponse.expires_in * 1000)
          : null,
        status: "ACTIVE",
        revokedAt: null,
        lastRefreshedAt: new Date(),
        refreshFailCount: 0,
        lastRefreshError: null,
        credentialVersion: {
          increment: 1
        }
      }

      if (tokenResponse.refresh_token) {
        const encryptedRefresh = encryptionService.encrypt(tokenResponse.refresh_token)
        updateData.encryptedRefreshToken = Uint8Array.from(encryptedRefresh.encrypted)
        updateData.refreshTokenIv = Uint8Array.from(encryptedRefresh.iv)
      }

      if (tokenResponse.scope) {
        updateData.scopes = tokenResponse.scope.split(" ").filter(Boolean)
      }

      await prisma.userApiConnection.update({
        where: { id: connection.id },
        data: updateData
      })

      await prisma.userApiConnectionEvent.create({
        data: {
          userApiConnectionId: connection.id,
          eventType: "REFRESH_SUCCEEDED",
          message: "OAuth refresh succeeded"
        }
      })

      logGoogleAuthDebug("oauth refresh succeeded", {
        connectionId: connection.id,
        apiSlug: api.slug,
        receivedNewRefreshToken: Boolean(tokenResponse.refresh_token),
        expiresInSeconds: tokenResponse.expires_in ?? null
      })

      return {
        accessToken: tokenResponse.access_token,
        refreshed: true,
        connectionIsUsable: true
      }
    } catch (error) {
      if (error instanceof GoogleOAuthError && hasInvalidGrant(error)) {
        logGoogleAuthDebug("oauth refresh failed with invalid_grant", {
          connectionId: connection.id,
          apiSlug: api.slug
        })

        await prisma.userApiConnection.update({
          where: { id: connection.id },
          data: {
            status: "NEEDS_REAUTH",
            revokedAt: new Date(),
            lastRefreshError: "invalid_grant",
            refreshFailCount: {
              increment: 1
            }
          }
        })

        await prisma.userApiConnectionEvent.create({
          data: {
            userApiConnectionId: connection.id,
            eventType: "REFRESH_FAILED",
            message: "OAuth refresh failed with invalid_grant",
            metadata: {
              error: "invalid_grant"
            }
          }
        })
      } else {
        logGoogleAuthDebug("oauth refresh failed with non-invalid_grant error", {
          connectionId: connection.id,
          apiSlug: api.slug,
          error: error instanceof Error ? error.message : "refresh_failed"
        })

        await prisma.userApiConnection.update({
          where: { id: connection.id },
          data: {
            refreshFailCount: {
              increment: 1
            },
            lastRefreshError: error instanceof Error ? error.message : "refresh_failed"
          }
        })

        await prisma.userApiConnectionEvent.create({
          data: {
            userApiConnectionId: connection.id,
            eventType: "REFRESH_FAILED",
            message: "OAuth refresh failed",
            metadata: {
              error: error instanceof Error ? error.message : "refresh_failed"
            }
          }
        })
      }

      return {
        accessToken: "",
        refreshed: false,
        connectionIsUsable: false,
        failureReason:
          error instanceof GoogleOAuthError && hasInvalidGrant(error)
            ? "INVALID_GRANT"
            : "REFRESH_FAILED"
      }
    }
  }
}

export const googleAuthManager = new GoogleAuthManager()

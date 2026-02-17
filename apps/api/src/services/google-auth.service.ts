import type { Api, UserApiConnection } from "@snip/db"
import { prisma } from "@snip/db"
import { encryptionService } from "./encryption.service.js"
import { OAuthTokenExchangeError, refreshAccessToken } from "./oauth.service.js"

const EXPIRY_SKEW_MS = 5 * 60 * 1000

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
}

function isExpiringSoon(expiresAt: Date | null): boolean {
  if (!expiresAt) {
    return false
  }

  return expiresAt.getTime() <= Date.now() + EXPIRY_SKEW_MS
}

function hasInvalidGrant(error: OAuthTokenExchangeError): boolean {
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
      return {
        accessToken: "",
        refreshed: false,
        connectionIsUsable: false
      }
    }

    const hasRefresh = Boolean(connection.encryptedRefreshToken && connection.refreshTokenIv)
    const shouldRefresh = hasRefresh && isExpiringSoon(connection.accessTokenExpiresAt)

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
      return refreshed
    }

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
      return {
        accessToken: "",
        refreshed: false,
        connectionIsUsable: false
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
        connectionIsUsable: false
      }
    }

    const decryptedRefreshToken = encryptionService.decrypt(
      Buffer.from(connection.encryptedRefreshToken),
      Buffer.from(connection.refreshTokenIv)
    )

    try {
      const tokenResponse = await refreshAccessToken(api, decryptedRefreshToken)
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
        lastRefreshError: null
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

      return {
        accessToken: tokenResponse.access_token,
        refreshed: true,
        connectionIsUsable: true
      }
    } catch (error) {
      if (error instanceof OAuthTokenExchangeError && hasInvalidGrant(error)) {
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
        connectionIsUsable: false
      }
    }
  }
}

export const googleAuthManager = new GoogleAuthManager()

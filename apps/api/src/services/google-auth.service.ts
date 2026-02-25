import type { Api } from "@snip/db"
import { prisma } from "@snip/db"
import { encryptionService } from "./encryption.service.js"
import { GoogleOAuthError, refreshGoogleAccessToken } from "./google/google-oauth-client.js"

const EXPIRY_SKEW_MS = 5 * 60 * 1000
const NEEDS_REAUTH_FAILURE_THRESHOLD = 2

function logGoogleAuthDebug(message: string, metadata: Record<string, unknown>) {
  console.warn("[google-auth-debug]", message, metadata)
}

type GoogleConnection = {
  id: string
  status: "ACTIVE" | "REVOKED" | "DISABLED"
  scopes: string[]
  credential: {
    credentialType: "OAUTH2" | "BEARER_TOKEN"
    encryptedAccessToken: Uint8Array<ArrayBuffer> | null
    accessTokenIv: Uint8Array<ArrayBuffer> | null
    accessTokenExpiresAt: Date | null
    encryptedRefreshToken: Uint8Array<ArrayBuffer> | null
    refreshTokenIv: Uint8Array<ArrayBuffer> | null
    refreshFailCount: number
    needsReauthSince: Date | null
  } | null
}

interface AccessTokenResult {
  accessToken: string
  refreshed: boolean
  connectionIsUsable: boolean
  failureReason?:
    | "CONNECTION_NOT_ACTIVE"
    | "MISSING_CREDENTIAL"
    | "MISSING_ACCESS_TOKEN"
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

function decryptAccessToken(credential: GoogleConnection["credential"]): string | null {
  if (!credential?.encryptedAccessToken || !credential.accessTokenIv) {
    return null
  }

  return encryptionService.decrypt(
    Buffer.from(credential.encryptedAccessToken),
    Buffer.from(credential.accessTokenIv)
  )
}

function hasRefreshToken(credential: GoogleConnection["credential"]): boolean {
  return Boolean(credential?.encryptedRefreshToken && credential.refreshTokenIv)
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

    const credential = connection.credential
    if (!credential || credential.credentialType !== "OAUTH2") {
      logGoogleAuthDebug("connection credential is missing or not oauth", {
        connectionId: connection.id,
        apiSlug: api.slug,
        credentialType: credential?.credentialType ?? null
      })

      return {
        accessToken: "",
        refreshed: false,
        connectionIsUsable: false,
        failureReason: "MISSING_CREDENTIAL"
      }
    }

    const currentAccessToken = decryptAccessToken(credential)
    if (!currentAccessToken) {
      logGoogleAuthDebug("connection credential is missing access token", {
        connectionId: connection.id,
        apiSlug: api.slug
      })

      return {
        accessToken: "",
        refreshed: false,
        connectionIsUsable: false,
        failureReason: "MISSING_ACCESS_TOKEN"
      }
    }

    const hasRefresh = hasRefreshToken(credential)
    const shouldRefresh = hasRefresh && isExpiringSoon(credential.accessTokenExpiresAt)

    logGoogleAuthDebug("evaluated token freshness", {
      connectionId: connection.id,
      apiSlug: api.slug,
      hasRefresh,
      accessTokenExpiresAt: credential.accessTokenExpiresAt?.toISOString() ?? null,
      shouldRefresh,
      refreshFailCount: credential.refreshFailCount,
      needsReauthSince: credential.needsReauthSince?.toISOString() ?? null
    })

    if (!shouldRefresh) {
      return {
        accessToken: currentAccessToken,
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
      accessToken: currentAccessToken,
      refreshed: false,
      connectionIsUsable: true
    }
  }

  async refreshAndGetAccessToken(connection: GoogleConnection, api: Api): Promise<AccessTokenResult> {
    if (!hasRefreshToken(connection.credential)) {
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
    const credential = connection.credential
    if (!credential || credential.credentialType !== "OAUTH2") {
      return {
        accessToken: "",
        refreshed: false,
        connectionIsUsable: false,
        failureReason: "MISSING_CREDENTIAL"
      }
    }

    if (!credential.encryptedRefreshToken || !credential.refreshTokenIv) {
      return {
        accessToken: "",
        refreshed: false,
        connectionIsUsable: false,
        failureReason: "MISSING_REFRESH_TOKEN"
      }
    }

    const decryptedRefreshToken = encryptionService.decrypt(
      Buffer.from(credential.encryptedRefreshToken),
      Buffer.from(credential.refreshTokenIv)
    )

    try {
      const tokenResponse = await refreshGoogleAccessToken(api, decryptedRefreshToken)
      const encryptedAccess = encryptionService.encrypt(tokenResponse.access_token)
      const accessTokenExpiresAt = tokenResponse.expires_in
        ? new Date(Date.now() + tokenResponse.expires_in * 1000)
        : null

      const updateData: Parameters<typeof prisma.userApiConnectionCredential.update>[0]["data"] = {
        encryptedAccessToken: Uint8Array.from(encryptedAccess.encrypted),
        accessTokenIv: Uint8Array.from(encryptedAccess.iv),
        accessTokenExpiresAt,
        expiresAt: accessTokenExpiresAt,
        status: "ACTIVE",
        needsReauthSince: null,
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

      await prisma.userApiConnectionCredential.update({
        where: { userApiConnectionId: connection.id },
        data: updateData
      })

      if (tokenResponse.scope) {
        await prisma.userApiConnection.update({
          where: { id: connection.id },
          data: {
            scopes: tokenResponse.scope.split(" ").filter(Boolean)
          }
        })
      }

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
      const isInvalidGrant = error instanceof GoogleOAuthError && hasInvalidGrant(error)
      const refreshError = isInvalidGrant
        ? "invalid_grant"
        : error instanceof Error
          ? error.message
          : "refresh_failed"

      logGoogleAuthDebug(isInvalidGrant ? "oauth refresh failed with invalid_grant" : "oauth refresh failed", {
        connectionId: connection.id,
        apiSlug: api.slug,
        error: refreshError
      })

      const failedCredential = await prisma.userApiConnectionCredential.update({
        where: { userApiConnectionId: connection.id },
        data: {
          refreshFailCount: {
            increment: 1
          },
          lastRefreshError: refreshError
        },
        select: {
          refreshFailCount: true,
          needsReauthSince: true
        }
      })

      if (isInvalidGrant || failedCredential.refreshFailCount >= NEEDS_REAUTH_FAILURE_THRESHOLD) {
        await prisma.userApiConnectionCredential.update({
          where: { userApiConnectionId: connection.id },
          data: {
            status: "NEEDS_REAUTH",
            needsReauthSince: failedCredential.needsReauthSince ?? new Date()
          }
        })
      }

      await prisma.userApiConnectionEvent.create({
        data: {
          userApiConnectionId: connection.id,
          eventType: "REFRESH_FAILED",
          message: isInvalidGrant ? "OAuth refresh failed with invalid_grant" : "OAuth refresh failed",
          metadata: {
            error: refreshError
          }
        }
      })

      return {
        accessToken: "",
        refreshed: false,
        connectionIsUsable: false,
        failureReason: isInvalidGrant ? "INVALID_GRANT" : "REFRESH_FAILED"
      }
    }
  }
}

export const googleAuthManager = new GoogleAuthManager()

import type { Api, UserApiConnection } from "@snip/db"
import { prisma } from "@snip/db"
import { encryptionService } from "./encryption.service.js"
import { OAuthTokenExchangeError, refreshAccessToken } from "./oauth.service.js"

const REFRESH_TOKEN_IV_LENGTH = 12
const EXPIRY_SKEW_MS = 5 * 60 * 1000

type GoogleConnection = Pick<
  UserApiConnection,
  "id" | "encryptedToken" | "encryptedRefresh" | "tokenIv" | "tokenExpiresAt" | "isActive"
>

interface AccessTokenResult {
  accessToken: string
  refreshed: boolean
  connectionIsUsable: boolean
}

function decodeEncryptedRefreshToken(encodedRefresh: Buffer): { iv: Buffer; encrypted: Buffer } {
  if (encodedRefresh.length <= REFRESH_TOKEN_IV_LENGTH) {
    throw new Error("Encrypted refresh token payload is invalid")
  }

  return {
    iv: encodedRefresh.subarray(0, REFRESH_TOKEN_IV_LENGTH),
    encrypted: encodedRefresh.subarray(REFRESH_TOKEN_IV_LENGTH)
  }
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
    if (!connection.isActive) {
      return {
        accessToken: "",
        refreshed: false,
        connectionIsUsable: false
      }
    }

    const shouldRefresh = Boolean(connection.encryptedRefresh) && isExpiringSoon(connection.tokenExpiresAt)

    if (!shouldRefresh) {
      return {
        accessToken: encryptionService.decrypt(
          Buffer.from(connection.encryptedToken),
          Buffer.from(connection.tokenIv)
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
        Buffer.from(connection.encryptedToken),
        Buffer.from(connection.tokenIv)
      ),
      refreshed: false,
      connectionIsUsable: true
    }
  }

  async refreshAndGetAccessToken(connection: GoogleConnection, api: Api): Promise<AccessTokenResult> {
    if (!connection.encryptedRefresh) {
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
    if (!connection.encryptedRefresh) {
      return {
        accessToken: "",
        refreshed: false,
        connectionIsUsable: false
      }
    }

    const refreshPayload = decodeEncryptedRefreshToken(Buffer.from(connection.encryptedRefresh))
    const decryptedRefreshToken = encryptionService.decrypt(refreshPayload.encrypted, refreshPayload.iv)

    try {
      const tokenResponse = await refreshAccessToken(api, decryptedRefreshToken)
      const encryptedToken = encryptionService.encrypt(tokenResponse.access_token)

      const updateData: Parameters<typeof prisma.userApiConnection.update>[0]["data"] = {
        encryptedToken: Uint8Array.from(encryptedToken.encrypted),
        tokenIv: Uint8Array.from(encryptedToken.iv),
        tokenExpiresAt: tokenResponse.expires_in
          ? new Date(Date.now() + tokenResponse.expires_in * 1000)
          : null
      }

      if (tokenResponse.refresh_token) {
        const encryptedRefresh = encryptionService.encrypt(tokenResponse.refresh_token)
        updateData.encryptedRefresh = Uint8Array.from(
          Buffer.concat([encryptedRefresh.iv, encryptedRefresh.encrypted])
        )
      }

      if (tokenResponse.scope) {
        updateData.scopes = tokenResponse.scope.split(" ").filter((scope) => scope.length > 0)
      }

      await prisma.userApiConnection.update({
        where: { id: connection.id },
        data: updateData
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
            isActive: false,
            revokedAt: new Date()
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

import { prisma } from "@snip/db"
import { encryptionService } from "../encryption.service.js"
import { GoogleOAuthError, revokeGoogleToken } from "../google/google-oauth-client.js"

export class RevokeConnectionError extends Error {
  readonly upstreamStatus: number | undefined
  readonly upstreamResponseText: string | undefined

  constructor(
    message: string,
    readonly code: "NOT_FOUND" | "UPSTREAM_REVOKE_FAILED",
    options?: {
      upstreamStatus?: number
      upstreamResponseText?: string
    }
  ) {
    super(message)
    this.name = "RevokeConnectionError"
    this.upstreamStatus = options?.upstreamStatus
    this.upstreamResponseText = options?.upstreamResponseText
  }
}

interface RevokeConnectionInput {
  connectionId: string
  userId: string
}

export async function revokeConnection({ connectionId, userId }: RevokeConnectionInput): Promise<void> {
  const connection = await prisma.userApiConnection.findUnique({
    where: { id: connectionId },
    include: {
      api: true,
      credential: true
    }
  })

  if (!connection || connection.userId !== userId) {
    throw new RevokeConnectionError("Connection not found", "NOT_FOUND")
  }

  if (connection.status === "REVOKED" || connection.disabledAt || connection.revokedAt) {
    return
  }

  if (connection.api.slug.startsWith("google")) {
    if (!connection.credential) {
      throw new RevokeConnectionError(
        "Connection credentials are missing. Reconnect the API and try again.",
        "UPSTREAM_REVOKE_FAILED"
      )
    }

    const tokenToRevoke =
      connection.credential.encryptedRefreshToken && connection.credential.refreshTokenIv
        ? encryptionService.decrypt(
            Buffer.from(connection.credential.encryptedRefreshToken),
            Buffer.from(connection.credential.refreshTokenIv)
          )
        : connection.credential.encryptedAccessToken && connection.credential.accessTokenIv
          ? encryptionService.decrypt(
              Buffer.from(connection.credential.encryptedAccessToken),
              Buffer.from(connection.credential.accessTokenIv)
            )
          : null

    if (!tokenToRevoke) {
      throw new RevokeConnectionError(
        "Connection credentials are missing. Reconnect the API and try again.",
        "UPSTREAM_REVOKE_FAILED"
      )
    }

    try {
      await revokeGoogleToken(tokenToRevoke)
    } catch (error) {
      if (error instanceof GoogleOAuthError) {
        throw new RevokeConnectionError(
          "Failed to revoke Google OAuth token. Please try again.",
          "UPSTREAM_REVOKE_FAILED",
          {
            upstreamStatus: error.status,
            upstreamResponseText: error.responseText
          }
        )
      }
      throw new RevokeConnectionError(
        "Failed to revoke Google OAuth token. Please try again.",
        "UPSTREAM_REVOKE_FAILED"
      )
    }
  }

  const now = new Date()

  await prisma.userApiConnection.update({
    where: { id: connection.id },
    data: {
      disabledAt: now,
      disabledReasonCode: "USER_REQUEST",
      disabledReason: "Disconnected by user",
      status: "REVOKED",
      revokedAt: now
    }
  })

  await prisma.userApiConnectionEvent.create({
    data: {
      userApiConnectionId: connection.id,
      eventType: "REVOKED",
      message: "Connection revoked by user",
      metadata: {
        apiSlug: connection.api.slug
      }
    }
  })
}

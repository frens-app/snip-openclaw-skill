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
      api: true
    }
  })

  if (!connection || connection.userId !== userId) {
    throw new RevokeConnectionError("Connection not found", "NOT_FOUND")
  }

  if (connection.status === "REVOKED" || connection.disabledAt || connection.revokedAt) {
    return
  }

  if (connection.api.slug.startsWith("google")) {
    const tokenToRevoke =
      connection.encryptedRefreshToken && connection.refreshTokenIv
        ? encryptionService.decrypt(
            Buffer.from(connection.encryptedRefreshToken),
            Buffer.from(connection.refreshTokenIv)
          )
        : encryptionService.decrypt(
            Buffer.from(connection.encryptedAccessToken),
            Buffer.from(connection.accessTokenIv)
          )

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
      revokedAt: now,
      lastRefreshError: null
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

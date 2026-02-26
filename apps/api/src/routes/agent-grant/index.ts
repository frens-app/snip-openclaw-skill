import type { FastifyPluginAsync } from "fastify"
import { AgentAuthMethod, AgentPlatform, Prisma, prisma } from "@snip/db"
import { config } from "../../config.js"
import {
  generateAgentToken,
  getAgentBearerTokenPrefix,
  hashAgentBearerToken
} from "../../lib/tokenGen.js"
import { decryptToken, encryptToken } from "../../utils/token-encryption.js"
import { generateDeviceCode, generateUserCode, hashDeviceCode } from "../../utils/agent-grant-codes.js"

const AUTHORIZE_RATE_LIMIT_MAX = 10
const AUTHORIZE_RATE_LIMIT_WINDOW_MS = 60_000
const POLL_INTERVAL_SECONDS = 5
const GRANT_TTL_SECONDS = 15 * 60
const CLEANUP_INTERVAL_MS = 5 * 60_000
const VERIFICATION_URL_BASE = `${config.publicWebBaseUrl.replace(/\/+$/, "")}/connect`

type CounterWindow = {
  count: number
  windowStartAtMs: number
}

const authorizeRateLimitByIp = new Map<string, CounterWindow>()
const nextPollAllowedAtByDeviceCodeHash = new Map<string, number>()
const deviceGrantEncryptionKey = Buffer.from(config.deviceGrantEncryptionKey, "base64")

function sanitizeOptionalText(value: unknown): string | null {
  if (typeof value !== "string") {
    return null
  }

  const trimmed = value.trim()
  if (!trimmed) {
    return null
  }

  return trimmed.slice(0, 120)
}

function parseAgentPlatform(value: unknown): AgentPlatform | null {
  if (typeof value !== "string") {
    return null
  }

  const normalized = value.trim().toUpperCase()
  if (normalized === "CLAUDE_CODE") {
    return "CLAUDE_CODE"
  }
  if (normalized === "OPENAI_CODEX") {
    return "OPENAI_CODEX"
  }
  if (normalized === "OPENCLAW") {
    return "OPENCLAW"
  }
  if (normalized === "OTHER") {
    return "OTHER"
  }

  return null
}

function parseUserCode(value: unknown): string | null {
  if (typeof value !== "string") {
    return null
  }

  const trimmed = value.trim()
  return /^\d{8}$/.test(trimmed) ? trimmed : null
}

function consumeAuthorizeRateLimit(ip: string): boolean {
  const nowMs = Date.now()
  const existing = authorizeRateLimitByIp.get(ip)
  if (!existing || existing.windowStartAtMs + AUTHORIZE_RATE_LIMIT_WINDOW_MS <= nowMs) {
    authorizeRateLimitByIp.set(ip, { count: 1, windowStartAtMs: nowMs })
    return true
  }

  if (existing.count >= AUTHORIZE_RATE_LIMIT_MAX) {
    return false
  }

  existing.count += 1
  authorizeRateLimitByIp.set(ip, existing)
  return true
}

function isPollingTooFast(deviceCodeHash: string): boolean {
  const nowMs = Date.now()
  const nextAllowedAtMs = nextPollAllowedAtByDeviceCodeHash.get(deviceCodeHash) ?? 0
  if (nowMs < nextAllowedAtMs) {
    return true
  }

  nextPollAllowedAtByDeviceCodeHash.set(deviceCodeHash, nowMs + POLL_INTERVAL_SECONDS * 1000)
  return false
}

function pruneRateLimitState() {
  const nowMs = Date.now()

  for (const [ip, value] of authorizeRateLimitByIp.entries()) {
    if (value.windowStartAtMs + AUTHORIZE_RATE_LIMIT_WINDOW_MS * 2 < nowMs) {
      authorizeRateLimitByIp.delete(ip)
    }
  }

  for (const [deviceCodeHash, nextAllowedAt] of nextPollAllowedAtByDeviceCodeHash.entries()) {
    if (nextAllowedAt + 5 * 60_000 < nowMs) {
      nextPollAllowedAtByDeviceCodeHash.delete(deviceCodeHash)
    }
  }
}

function isUniqueConstraintError(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002"
}

function permissionSummaryFromDefaults(operations: { key: string; defaultApprovalMode: "AUTO" | "MANUAL" | "BLOCK" }[]) {
  return operations.reduce(
    (accumulator, operation) => {
      if (operation.defaultApprovalMode === "AUTO") {
        accumulator.auto.push(operation.key)
      } else {
        accumulator.manual.push(operation.key)
      }
      return accumulator
    },
    {
      auto: [] as string[],
      manual: [] as string[]
    }
  )
}

async function cleanupExpiredPendingAgentGrants(logger: { warn: (obj: unknown, msg: string) => void }) {
  try {
    await prisma.pendingAgentGrant.deleteMany({
      where: {
        expiresAt: {
          lt: new Date()
        }
      }
    })
  } catch (error) {
    logger.warn(
      { error: error instanceof Error ? error.message : String(error) },
      "Failed to clean up expired pending agent grants"
    )
  }
}

const agentGrantRoutes: FastifyPluginAsync = async (app) => {
  let cleanupTimer: NodeJS.Timeout | null = null

  app.addHook("onReady", async () => {
    await cleanupExpiredPendingAgentGrants(app.log)
    cleanupTimer = setInterval(() => {
      void cleanupExpiredPendingAgentGrants(app.log)
    }, CLEANUP_INTERVAL_MS)
    cleanupTimer.unref()
  })

  app.addHook("onClose", async () => {
    if (cleanupTimer) {
      clearInterval(cleanupTimer)
      cleanupTimer = null
    }
  })

  app.post("/authorize", async (request, reply) => {
    pruneRateLimitState()

    if (!consumeAuthorizeRateLimit(request.ip)) {
      return reply.status(429).send({ error: "rate_limited" })
    }

    const body = (request.body ?? {}) as {
      platform?: string
      client_name?: string
      device_name?: string
      agent_name?: string
    }

    const platform = parseAgentPlatform(body.platform)
    if (!platform) {
      return reply.status(400).send({
        error: "invalid_request",
        message: "platform must be CLAUDE_CODE, OPENAI_CODEX, OPENCLAW, or OTHER"
      })
    }

    const clientName = sanitizeOptionalText(body.client_name)
    const deviceName = sanitizeOptionalText(body.device_name)
    const agentName = sanitizeOptionalText(body.agent_name)
    const expiresAt = new Date(Date.now() + GRANT_TTL_SECONDS * 1000)

    let created:
      | {
          deviceCode: string
          userCode: string
        }
      | null = null

    for (let attempt = 0; attempt < 10; attempt += 1) {
      const deviceCode = generateDeviceCode()
      const userCode = generateUserCode()

      try {
        await prisma.pendingAgentGrant.create({
          data: {
            deviceCodeHash: hashDeviceCode(deviceCode),
            userCode,
            platform,
            clientName,
            deviceName,
            agentName,
            expiresAt
          }
        })

        created = { deviceCode, userCode }
        break
      } catch (error) {
        if (!isUniqueConstraintError(error)) {
          throw error
        }
      }
    }

    if (!created) {
      return reply.status(503).send({
        error: "temporarily_unavailable",
        message: "Could not allocate a unique grant code"
      })
    }

    const verificationUrlComplete = `${VERIFICATION_URL_BASE}/${created.userCode}`

    return reply.send({
      device_code: created.deviceCode,
      user_code: created.userCode,
      verification_url: VERIFICATION_URL_BASE,
      verification_url_complete: verificationUrlComplete,
      redirect_url: verificationUrlComplete,
      expires_in: GRANT_TTL_SECONDS,
      interval: POLL_INTERVAL_SECONDS
    })
  })

  app.post(
    "/approve",
    {
      preHandler: [app.authenticate]
    },
    async (request, reply) => {
      if (!request.authUser) {
        return reply.status(401).send({ message: "Unauthorized" })
      }

      const body = (request.body ?? {}) as {
        user_code?: string
        agent_client_name?: string
      }

      const userCode = parseUserCode(body.user_code)
      if (!userCode) {
        return reply.status(400).send({ error: "invalid_request", message: "user_code must be an 8-digit string" })
      }

      const activeConnections = await prisma.userApiConnection.findMany({
        where: {
          userId: request.authUser.userId,
          status: "ACTIVE"
        },
        select: {
          apiSlug: true
        },
        distinct: ["apiSlug"]
      })

      if (!activeConnections.length) {
        return reply.status(400).send({ error: "no_connected_services" })
      }

      const operations = await prisma.apiOperation.findMany({
        where: {
          apiSlug: {
            in: activeConnections.map((item) => item.apiSlug)
          },
          disabledAt: null
        },
        select: {
          key: true,
          defaultApprovalMode: true
        }
      })

      if (!operations.length) {
        return reply.status(400).send({ error: "no_available_operations" })
      }

      const now = new Date()
      const parsedAgentClientName = sanitizeOptionalText(body.agent_client_name)

      try {
        const result = await prisma.$transaction(async (tx) => {
          const pendingGrant = await tx.pendingAgentGrant.findUnique({
            where: { userCode }
          })

          if (!pendingGrant || pendingGrant.status !== "PENDING" || pendingGrant.expiresAt <= now) {
            throw new Error("invalid_or_expired_code")
          }

          const agentClient = await tx.agentClient.create({
            data: {
              userId: request.authUser!.userId,
              label: parsedAgentClientName ?? pendingGrant.agentName ?? pendingGrant.clientName ?? "OpenClaw Agent",
              platform: pendingGrant.platform
            }
          })

          const rawToken = generateAgentToken()
          const tokenHash = hashAgentBearerToken(rawToken)
          const tokenPrefix = getAgentBearerTokenPrefix(rawToken)

          const credential = await tx.agentClientCredential.create({
            data: {
              agentClientId: agentClient.id,
              authMethod: AgentAuthMethod.BEARER_TOKEN,
              bearerTokenHash: tokenHash,
              bearerTokenPrefix: tokenPrefix
            }
          })

          await tx.agentPermission.createMany({
            data: operations.map((operation) => ({
              agentClientId: agentClient.id,
              operationKey: operation.key,
              approvalMode: operation.defaultApprovalMode
            }))
          })

          const encryptedBearerToken = encryptToken(rawToken, deviceGrantEncryptionKey)

          const updateResult = await tx.pendingAgentGrant.updateMany({
            where: {
              id: pendingGrant.id,
              status: "PENDING",
              expiresAt: {
                gt: now
              }
            },
            data: {
              status: "APPROVED",
              userId: request.authUser!.userId,
              encryptedBearerToken,
              agentClientId: agentClient.id,
              agentClientCredentialId: credential.id
            }
          })

          if (updateResult.count !== 1) {
            throw new Error("grant_already_resolved")
          }

          return {
            agentClientId: agentClient.id,
            permissionsSummary: permissionSummaryFromDefaults(operations)
          }
        })

        return reply.send({
          status: "approved",
          agent_client_id: result.agentClientId,
          permissions_summary: result.permissionsSummary
        })
      } catch (error) {
        if (error instanceof Error && error.message === "invalid_or_expired_code") {
          return reply.status(404).send({ error: "invalid_or_expired_code" })
        }
        if (error instanceof Error && error.message === "grant_already_resolved") {
          return reply.status(409).send({ error: "grant_already_resolved" })
        }
        throw error
      }
    }
  )

  app.post(
    "/deny",
    {
      preHandler: [app.authenticate]
    },
    async (request, reply) => {
      if (!request.authUser) {
        return reply.status(401).send({ message: "Unauthorized" })
      }

      const body = (request.body ?? {}) as { user_code?: string }
      const userCode = parseUserCode(body.user_code)
      if (!userCode) {
        return reply.status(400).send({ error: "invalid_request", message: "user_code must be an 8-digit string" })
      }

      const now = new Date()
      const pendingGrant = await prisma.pendingAgentGrant.findUnique({
        where: { userCode }
      })

      if (!pendingGrant || pendingGrant.status !== "PENDING" || pendingGrant.expiresAt <= now) {
        return reply.status(404).send({ error: "invalid_or_expired_code" })
      }

      await prisma.pendingAgentGrant.update({
        where: { id: pendingGrant.id },
        data: {
          status: "DENIED",
          userId: request.authUser.userId
        }
      })

      return reply.send({ status: "denied" })
    }
  )

  app.post("/token", async (request, reply) => {
    pruneRateLimitState()

    const body = (request.body ?? {}) as { device_code?: string }
    const deviceCode = typeof body.device_code === "string" ? body.device_code.trim() : ""
    if (!deviceCode) {
      return reply.status(400).send({ error: "invalid_request" })
    }

    const deviceCodeHash = hashDeviceCode(deviceCode)
    if (isPollingTooFast(deviceCodeHash)) {
      return reply.status(429).send({ error: "slow_down" })
    }

    const grant = await prisma.pendingAgentGrant.findUnique({
      where: { deviceCodeHash }
    })

    if (!grant) {
      return reply.status(400).send({ error: "invalid_grant" })
    }

    if (grant.expiresAt <= new Date()) {
      if (grant.status === "PENDING") {
        await prisma.pendingAgentGrant.update({
          where: { id: grant.id },
          data: { status: "EXPIRED" }
        })
      }
      return reply.status(400).send({ error: "expired_token" })
    }

    if (grant.status === "PENDING") {
      return reply.status(400).send({ error: "authorization_pending" })
    }

    if (grant.status === "DENIED") {
      await prisma.pendingAgentGrant.delete({
        where: { id: grant.id }
      })
      return reply.status(400).send({ error: "access_denied" })
    }

    if (grant.status === "APPROVED") {
      if (!grant.encryptedBearerToken) {
        return reply.status(400).send({ error: "invalid_grant" })
      }

      const accessToken = decryptToken(grant.encryptedBearerToken, deviceGrantEncryptionKey)
      await prisma.pendingAgentGrant.delete({
        where: { id: grant.id }
      })

      return reply.send({
        access_token: accessToken,
        token_type: "bearer"
      })
    }

    return reply.status(400).send({ error: "expired_token" })
  })

  app.get(
    "/:userCode",
    {
      preHandler: [app.authenticate]
    },
    async (request, reply) => {
      if (!request.authUser) {
        return reply.status(401).send({ message: "Unauthorized" })
      }

      const { userCode } = request.params as { userCode: string }
      if (!parseUserCode(userCode)) {
        return reply.status(404).send({ message: "Pending grant not found" })
      }

      const grant = await prisma.pendingAgentGrant.findUnique({
        where: { userCode }
      })

      if (!grant || grant.status !== "PENDING" || grant.expiresAt <= new Date()) {
        return reply.status(404).send({ message: "Pending grant not found" })
      }

      return reply.send({
        user_code: grant.userCode,
        status: grant.status,
        platform: grant.platform,
        client_name: grant.clientName,
        device_name: grant.deviceName,
        agent_name: grant.agentName,
        expires_at: grant.expiresAt.toISOString(),
        created_at: grant.createdAt.toISOString()
      })
    }
  )
}

export default agentGrantRoutes

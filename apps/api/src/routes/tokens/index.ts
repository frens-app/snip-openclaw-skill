import type { FastifyPluginAsync } from "fastify"
import { AgentAuthMethod, AgentPlatform, prisma } from "@snip/db"
import {
  generateAgentToken,
  getAgentBearerTokenPrefix,
  hashAgentBearerToken
} from "../../lib/tokenGen.js"
import { config } from "../../config.js"
import { buildChatGptSetupMessage } from "../../services/agent-instruction-template.service.js"

const setupMessageVersion = "v5-pending-terminal-guardrails"

function toDateOrNull(value?: string | null): Date | null {
  if (!value) {
    return null
  }
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

function parseAgentPlatform(input?: string | null): AgentPlatform | null {
  if (input === undefined || input === null) {
    return null
  }

  const normalized = input.trim().toUpperCase()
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

function parseMaxRequestsPerHour(input?: number | null): number | null {
  if (input === undefined || input === null) {
    return null
  }
  if (!Number.isFinite(input)) {
    return null
  }
  const value = Math.floor(input)
  if (value < 1 || value > 100000) {
    return null
  }
  return value
}

type PermissionInput = {
  operationKey: string
  approvalMode: "AUTO" | "MANUAL" | "BLOCK"
}

type OperationRecord = {
  key: string
  validApprovalModes: ("AUTO" | "MANUAL" | "BLOCK")[]
}

function findInvalidApprovalMode(
  permissions: PermissionInput[],
  operations: OperationRecord[]
):
  | {
      operationKey: string
      approvalMode: "AUTO" | "MANUAL" | "BLOCK"
      validApprovalModes: ("AUTO" | "MANUAL" | "BLOCK")[]
    }
  | null {
  const operationMap = new Map(operations.map((operation) => [operation.key, operation]))

  for (const permission of permissions) {
    const operation = operationMap.get(permission.operationKey)
    if (!operation) {
      continue
    }

    if (!operation.validApprovalModes.includes(permission.approvalMode)) {
      return {
        operationKey: permission.operationKey,
        approvalMode: permission.approvalMode,
        validApprovalModes: operation.validApprovalModes
      }
    }
  }

  return null
}

function operationSlugFromKey(operationKey: string): string {
  const [, slug] = operationKey.split(":")
  return slug ?? operationKey
}

function toPermissionSummary(permission: {
  id: string
  operationKey: string
  approvalMode: "AUTO" | "MANUAL" | "BLOCK"
  expiresAt: Date | null
  operation: {
    description: string | null
    displayName: string | null
    httpMethod: string | null
    pathPattern: string | null
    api: {
      name: string
      slug: string
    }
  }
}) {
  return {
    id: permission.id,
    operationKey: permission.operationKey,
    operationSlug: operationSlugFromKey(permission.operationKey),
    displayName: permission.operation.displayName,
    operationDescription: permission.operation.description,
    apiName: permission.operation.api.name,
    apiSlug: permission.operation.api.slug,
    httpMethod: permission.operation.httpMethod,
    pathPattern: permission.operation.pathPattern,
    method: permission.operation.httpMethod ?? "ACTION",
    approvalMode: permission.approvalMode,
    expiresAt: permission.expiresAt
  }
}

const tokenRoutes: FastifyPluginAsync = async (app) => {
  app.post(
    "/",
    {
      preHandler: [app.authenticate]
    },
    async (request, reply) => {
      if (!request.authUser) {
        return reply.status(401).send({ message: "Unauthorized" })
      }

      const body = request.body as {
        label?: string
        platform?: string | null
        maxRequestsPerHour?: number | null
        expiresAt?: string | null
        permissions?: {
          operationKey: string
          approvalMode: "AUTO" | "MANUAL" | "BLOCK"
          expiresAt?: string | null
        }[]
      }

      const label = body?.label?.trim()
      if (!label) {
        return reply.status(400).send({ message: "label is required" })
      }

      const parsedPlatform = parseAgentPlatform(body.platform)
      if (body.platform !== undefined && parsedPlatform === null) {
        return reply.status(400).send({ message: "platform must be CLAUDE_CODE, OPENAI_CODEX, OPENCLAW, or OTHER" })
      }

      const parsedMaxRequestsPerHour = parseMaxRequestsPerHour(body.maxRequestsPerHour)
      if (body.maxRequestsPerHour !== undefined && parsedMaxRequestsPerHour === null) {
        return reply.status(400).send({ message: "maxRequestsPerHour must be an integer between 1 and 100000" })
      }

      const permissions = body.permissions ?? []
      if (!permissions.length) {
        return reply.status(400).send({ message: "At least one permission is required" })
      }

      const operationKeys = [...new Set(permissions.map((permission) => permission.operationKey))]
      const operations = await prisma.apiOperation.findMany({
        where: {
          key: {
            in: operationKeys
          }
        },
        select: {
          key: true,
          validApprovalModes: true
        }
      })

      if (operations.length !== operationKeys.length) {
        return reply.status(400).send({ message: "One or more operationKeys are invalid" })
      }

      const invalidApprovalMode = findInvalidApprovalMode(permissions, operations)
      if (invalidApprovalMode) {
        return reply.status(400).send({
          message: "approvalMode is not allowed for operation",
          operationKey: invalidApprovalMode.operationKey,
          approvalMode: invalidApprovalMode.approvalMode,
          validApprovalModes: invalidApprovalMode.validApprovalModes
        })
      }

      const rawToken = generateAgentToken()
      const tokenHash = hashAgentBearerToken(rawToken)
      const tokenPrefix = getAgentBearerTokenPrefix(rawToken)
      const credentialExpiresAt = toDateOrNull(body.expiresAt)

      const created = await prisma.agentClient.create({
        data: {
          userId: request.authUser.userId,
          label,
          platform: parsedPlatform ?? "OTHER",
          ...(parsedMaxRequestsPerHour !== null ? { maxRequestsPerHour: parsedMaxRequestsPerHour } : {}),
          credentials: {
            create: {
              authMethod: AgentAuthMethod.BEARER_TOKEN,
              bearerTokenHash: tokenHash,
              bearerTokenPrefix: tokenPrefix,
              expiresAt: credentialExpiresAt
            }
          },
          permissions: {
            create: permissions.map((permission) => ({
              operationKey: permission.operationKey,
              approvalMode: permission.approvalMode,
              expiresAt: toDateOrNull(permission.expiresAt)
            }))
          }
        },
        include: {
          credentials: {
            where: {
              authMethod: AgentAuthMethod.BEARER_TOKEN
            },
            orderBy: {
              createdAt: "desc"
            },
            take: 1
          },
          permissions: {
            include: {
              operation: {
                include: {
                  api: true
                }
              }
            }
          }
        }
      })

      const activeBearerCredential = created.credentials[0] ?? null

      return {
        id: created.id,
        token: rawToken,
        activeBearerTokenPrefix: activeBearerCredential?.bearerTokenPrefix ?? tokenPrefix,
        label: created.label,
        platform: created.platform,
        maxRequestsPerHour: created.maxRequestsPerHour,
        expiresAt: activeBearerCredential?.expiresAt ?? null,
        lastUsedAt: created.lastUsedAt,
        isRevoked: created.isRevoked,
        createdAt: created.createdAt,
        permissions: created.permissions.map(toPermissionSummary),
        setupMessageVersion,
        chatgptSetupMessage: buildChatGptSetupMessage({
          apiBaseUrl: config.publicApiBaseUrl,
          tokenLabel: created.label
        })
      }
    }
  )

  app.get(
    "/",
    {
      preHandler: [app.authenticate]
    },
    async (request, reply) => {
      if (!request.authUser) {
        return reply.status(401).send({ message: "Unauthorized" })
      }

      const clients = await prisma.agentClient.findMany({
        where: {
          userId: request.authUser.userId
        },
        include: {
          credentials: {
            where: {
              authMethod: AgentAuthMethod.BEARER_TOKEN,
              isRevoked: false
            },
            orderBy: {
              createdAt: "desc"
            },
            take: 1
          },
          permissions: {
            include: {
              operation: {
                include: {
                  api: true
                }
              }
            }
          },
          _count: {
            select: {
              operationRequests: true
            }
          }
        },
        orderBy: {
          createdAt: "desc"
        }
      })

      return clients.map((client) => ({
        id: client.id,
        label: client.label,
        platform: client.platform,
        maxRequestsPerHour: client.maxRequestsPerHour,
        activeBearerTokenPrefix: client.credentials[0]?.bearerTokenPrefix ?? null,
        expiresAt: client.credentials[0]?.expiresAt ?? null,
        lastUsedAt: client.lastUsedAt,
        isRevoked: client.isRevoked,
        revokedAt: client.revokedAt,
        createdAt: client.createdAt,
        requestCount: client._count.operationRequests,
        permissions: client.permissions.map(toPermissionSummary)
      }))
    }
  )

  app.get(
    "/:clientId",
    {
      preHandler: [app.authenticate]
    },
    async (request, reply) => {
      if (!request.authUser) {
        return reply.status(401).send({ message: "Unauthorized" })
      }

      const { clientId } = request.params as { clientId: string }
      const client = await prisma.agentClient.findUnique({
        where: { id: clientId },
        include: {
          credentials: {
            where: {
              authMethod: AgentAuthMethod.BEARER_TOKEN,
              isRevoked: false
            },
            orderBy: {
              createdAt: "desc"
            },
            take: 1
          },
          permissions: {
            include: {
              operation: {
                include: {
                  api: true
                }
              }
            }
          },
          operationRequests: {
            orderBy: {
              createdAt: "desc"
            },
            take: 20
          }
        }
      })

      if (!client || client.userId !== request.authUser.userId) {
        return reply.status(404).send({ message: "Agent client not found" })
      }

      const activeBearerCredential = client.credentials[0] ?? null

      return {
        id: client.id,
        label: client.label,
        platform: client.platform,
        activeBearerTokenPrefix: activeBearerCredential?.bearerTokenPrefix ?? null,
        maxRequestsPerHour: client.maxRequestsPerHour,
        expiresAt: activeBearerCredential?.expiresAt ?? null,
        lastUsedAt: client.lastUsedAt,
        isRevoked: client.isRevoked,
        revokedAt: client.revokedAt,
        createdAt: client.createdAt,
        permissions: client.permissions.map(toPermissionSummary),
        recentRequests: client.operationRequests.map((requestItem) => ({
          ...requestItem,
          method: requestItem.httpMethod ?? "ACTION",
          httpMethod: requestItem.httpMethod
        })),
        setupMessageVersion,
        chatgptSetupMessage: buildChatGptSetupMessage({
          apiBaseUrl: config.publicApiBaseUrl,
          tokenLabel: client.label
        })
      }
    }
  )

  app.post(
    "/:clientId/revoke",
    {
      preHandler: [app.authenticate]
    },
    async (request, reply) => {
      if (!request.authUser) {
        return reply.status(401).send({ message: "Unauthorized" })
      }

      const { clientId } = request.params as { clientId: string }
      const client = await prisma.agentClient.findUnique({ where: { id: clientId } })

      if (!client || client.userId !== request.authUser.userId) {
        return reply.status(404).send({ message: "Agent client not found" })
      }

      const now = new Date()
      await prisma.$transaction(async (tx) => {
        await tx.agentClient.update({
          where: { id: clientId },
          data: {
            isRevoked: true,
            revokedAt: now
          }
        })

        await tx.agentClientCredential.updateMany({
          where: {
            agentClientId: clientId,
            isRevoked: false
          },
          data: {
            isRevoked: true,
            revokedAt: now,
            revokeReason: "client_revoked"
          }
        })
      })

      return { ok: true }
    }
  )

  app.put(
    "/:clientId",
    {
      preHandler: [app.authenticate]
    },
    async (request, reply) => {
      if (!request.authUser) {
        return reply.status(401).send({ message: "Unauthorized" })
      }

      const { clientId } = request.params as { clientId: string }
      const body = request.body as {
        label?: string | null
        platform?: string | null
        maxRequestsPerHour?: number | null
      }

      const client = await prisma.agentClient.findUnique({
        where: { id: clientId }
      })

      if (!client || client.userId !== request.authUser.userId) {
        return reply.status(404).send({ message: "Agent client not found" })
      }

      const updateData: {
        label?: string
        platform?: AgentPlatform
        maxRequestsPerHour?: number
      } = {}

      if (body.label !== undefined) {
        const label = body.label?.trim()
        if (!label) {
          return reply.status(400).send({ message: "label is required when provided" })
        }
        updateData.label = label
      }

      if (body.platform !== undefined) {
        const parsedPlatform = parseAgentPlatform(body.platform)
        if (parsedPlatform === null) {
          return reply.status(400).send({ message: "platform must be CLAUDE_CODE, OPENAI_CODEX, OPENCLAW, or OTHER" })
        }
        updateData.platform = parsedPlatform
      }

      if (body.maxRequestsPerHour !== undefined) {
        const parsedMaxRequestsPerHour = parseMaxRequestsPerHour(body.maxRequestsPerHour)
        if (parsedMaxRequestsPerHour === null) {
          return reply.status(400).send({ message: "maxRequestsPerHour must be an integer between 1 and 100000" })
        }
        updateData.maxRequestsPerHour = parsedMaxRequestsPerHour
      }

      if (!Object.keys(updateData).length) {
        return reply.status(400).send({ message: "No updates provided" })
      }

      const updated = await prisma.agentClient.update({
        where: { id: clientId },
        data: updateData,
        include: {
          credentials: {
            where: {
              authMethod: AgentAuthMethod.BEARER_TOKEN,
              isRevoked: false
            },
            orderBy: {
              createdAt: "desc"
            },
            take: 1
          }
        }
      })

      return {
        id: updated.id,
        label: updated.label,
        platform: updated.platform,
        activeBearerTokenPrefix: updated.credentials[0]?.bearerTokenPrefix ?? null,
        maxRequestsPerHour: updated.maxRequestsPerHour,
        expiresAt: updated.credentials[0]?.expiresAt ?? null,
        lastUsedAt: updated.lastUsedAt,
        isRevoked: updated.isRevoked,
        revokedAt: updated.revokedAt,
        createdAt: updated.createdAt
      }
    }
  )

  app.put(
    "/:clientId/permissions",
    {
      preHandler: [app.authenticate]
    },
    async (request, reply) => {
      if (!request.authUser) {
        return reply.status(401).send({ message: "Unauthorized" })
      }

      const { clientId } = request.params as { clientId: string }
      const body = request.body as {
        permissions?: {
          operationKey: string
          approvalMode: "AUTO" | "MANUAL" | "BLOCK"
          expiresAt?: string | null
        }[]
      }

      const client = await prisma.agentClient.findUnique({
        where: { id: clientId }
      })

      if (!client || client.userId !== request.authUser.userId) {
        return reply.status(404).send({ message: "Agent client not found" })
      }

      const permissions = body.permissions ?? []
      const operationKeys = [...new Set(permissions.map((permission) => permission.operationKey))]

      if (operationKeys.length) {
        const operations = await prisma.apiOperation.findMany({
          where: {
            key: {
              in: operationKeys
            }
          },
          select: {
            key: true,
            validApprovalModes: true
          }
        })

        if (operations.length !== operationKeys.length) {
          return reply.status(400).send({ message: "One or more operationKeys are invalid" })
        }

        const invalidApprovalMode = findInvalidApprovalMode(permissions, operations)
        if (invalidApprovalMode) {
          return reply.status(400).send({
            message: "approvalMode is not allowed for operation",
            operationKey: invalidApprovalMode.operationKey,
            approvalMode: invalidApprovalMode.approvalMode,
            validApprovalModes: invalidApprovalMode.validApprovalModes
          })
        }
      }

      await prisma.$transaction(async (tx) => {
        await tx.agentPermission.deleteMany({
          where: {
            agentClientId: clientId
          }
        })

        if (permissions.length) {
          await tx.agentPermission.createMany({
            data: permissions.map((permission) => ({
              agentClientId: clientId,
              operationKey: permission.operationKey,
              approvalMode: permission.approvalMode,
              expiresAt: toDateOrNull(permission.expiresAt)
            }))
          })
        }
      })

      const updated = await prisma.agentClient.findUnique({
        where: { id: clientId },
        include: {
          permissions: {
            include: {
              operation: {
                include: {
                  api: true
                }
              }
            }
          }
        }
      })

      return {
        id: updated?.id,
        permissions: updated?.permissions.map(toPermissionSummary) ?? []
      }
    }
  )

  app.post(
    "/:clientId/regenerate",
    {
      preHandler: [app.authenticate]
    },
    async (request, reply) => {
      if (!request.authUser) {
        return reply.status(401).send({ message: "Unauthorized" })
      }

      const { clientId } = request.params as { clientId: string }
      const client = await prisma.agentClient.findUnique({ where: { id: clientId } })

      if (!client || client.userId !== request.authUser.userId) {
        return reply.status(404).send({ message: "Agent client not found" })
      }

      if (client.isRevoked) {
        return reply.status(409).send({ message: "Agent client is revoked" })
      }

      const rawToken = generateAgentToken()
      const tokenHash = hashAgentBearerToken(rawToken)
      const tokenPrefix = getAgentBearerTokenPrefix(rawToken)
      const now = new Date()

      const createdCredential = await prisma.$transaction(async (tx) => {
        await tx.agentClientCredential.updateMany({
          where: {
            agentClientId: clientId,
            authMethod: AgentAuthMethod.BEARER_TOKEN,
            isRevoked: false
          },
          data: {
            isRevoked: true,
            revokedAt: now,
            revokeReason: "rotated"
          }
        })

        return tx.agentClientCredential.create({
          data: {
            agentClientId: clientId,
            authMethod: AgentAuthMethod.BEARER_TOKEN,
            bearerTokenHash: tokenHash,
            bearerTokenPrefix: tokenPrefix
          }
        })
      })

      return {
        id: client.id,
        token: rawToken,
        activeBearerTokenPrefix: createdCredential.bearerTokenPrefix,
        setupMessageVersion,
        chatgptSetupMessage: buildChatGptSetupMessage({
          apiBaseUrl: config.publicApiBaseUrl,
          tokenLabel: client.label
        })
      }
    }
  )
}

export default tokenRoutes

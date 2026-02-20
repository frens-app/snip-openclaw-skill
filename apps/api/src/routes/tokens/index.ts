import type { FastifyPluginAsync } from "fastify"
import { AgentPlatform, prisma } from "@snip/db"
import { generateAgentToken } from "../../lib/tokenGen.js"
import { config } from "../../config.js"
import { buildChatGptSetupMessage } from "../../services/agent-instruction-template.service.js"

function toDateOrNull(value?: string | null): Date | null {
  if (!value) {
    return null
  }
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

function parseAgentPlatform(input?: string | null): AgentPlatform {
  const normalized = input?.trim().toUpperCase()
  if (normalized === "CLAUDE") {
    return "CLAUDE"
  }
  if (normalized === "CHATGPT") {
    return "CHATGPT"
  }
  return "OTHER"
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

function findInvalidApprovalMode(
  permissions: { endpointId: string; approvalMode: "AUTO" | "MANUAL" | "BLOCK" }[],
  endpoints: { id: string; slug: string; validApprovalModes: ("AUTO" | "MANUAL" | "BLOCK")[] }[]
):
  | {
      endpointId: string
      endpointSlug: string
      approvalMode: "AUTO" | "MANUAL" | "BLOCK"
      validApprovalModes: ("AUTO" | "MANUAL" | "BLOCK")[]
    }
  | null {
  const endpointMap = new Map(endpoints.map((endpoint) => [endpoint.id, endpoint]))

  for (const permission of permissions) {
    const endpoint = endpointMap.get(permission.endpointId)
    if (!endpoint) {
      continue
    }

    if (!endpoint.validApprovalModes.includes(permission.approvalMode)) {
      return {
        endpointId: permission.endpointId,
        endpointSlug: endpoint.slug,
        approvalMode: permission.approvalMode,
        validApprovalModes: endpoint.validApprovalModes
      }
    }
  }

  return null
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
          endpointId: string
          approvalMode: "AUTO" | "MANUAL" | "BLOCK"
          expiresAt?: string | null
        }[]
      }

      const label = body?.label?.trim()
      if (!label) {
        return reply.status(400).send({ message: "label is required" })
      }

      const parsedMaxRequestsPerHour = parseMaxRequestsPerHour(body.maxRequestsPerHour)
      if (body.maxRequestsPerHour !== undefined && parsedMaxRequestsPerHour === null) {
        return reply.status(400).send({ message: "maxRequestsPerHour must be an integer between 1 and 100000" })
      }

      const permissions = body.permissions ?? []
      if (!permissions.length) {
        return reply.status(400).send({ message: "At least one permission is required" })
      }

      const endpointIds = [...new Set(permissions.map((permission) => permission.endpointId))]
      const endpoints = await prisma.apiEndpoint.findMany({
        where: {
          id: {
            in: endpointIds
          }
        },
        select: {
          id: true,
          slug: true,
          validApprovalModes: true
        }
      })

      if (endpoints.length !== endpointIds.length) {
        return reply.status(400).send({ message: "One or more endpointIds are invalid" })
      }

      const invalidApprovalMode = findInvalidApprovalMode(permissions, endpoints)
      if (invalidApprovalMode) {
        return reply.status(400).send({
          message: "approvalMode is not allowed for endpoint",
          endpointId: invalidApprovalMode.endpointId,
          endpointSlug: invalidApprovalMode.endpointSlug,
          approvalMode: invalidApprovalMode.approvalMode,
          validApprovalModes: invalidApprovalMode.validApprovalModes
        })
      }

      const opaqueToken = generateAgentToken()

      const created = await prisma.agentToken.create({
        data: {
          userId: request.authUser.userId,
          token: opaqueToken,
          label,
          platform: parseAgentPlatform(body.platform),
          ...(parsedMaxRequestsPerHour !== null ? { maxRequestsPerHour: parsedMaxRequestsPerHour } : {}),
          expiresAt: toDateOrNull(body.expiresAt),
          permissions: {
            create: permissions.map((permission) => ({
              endpointId: permission.endpointId,
              approvalMode: permission.approvalMode,
              expiresAt: toDateOrNull(permission.expiresAt)
            }))
          }
        },
        include: {
          permissions: {
            include: {
              endpoint: {
                include: {
                  api: true
                }
              }
            }
          }
        }
      })

      return {
        id: created.id,
        token: created.token,
        label: created.label,
        platform: created.platform,
        maxRequestsPerHour: created.maxRequestsPerHour,
        expiresAt: created.expiresAt,
        lastUsedAt: created.lastUsedAt,
        isRevoked: created.isRevoked,
        createdAt: created.createdAt,
        permissions: created.permissions.map((permission) => ({
          id: permission.id,
          endpointId: permission.endpointId,
          endpointSlug: permission.endpoint.slug,
          endpointDescription: permission.endpoint.description,
          apiName: permission.endpoint.api.name,
          apiSlug: permission.endpoint.api.slug,
          httpMethod: permission.endpoint.httpMethod,
          method: permission.endpoint.httpMethod ?? "ACTION",
          approvalMode: permission.approvalMode,
          expiresAt: permission.expiresAt
        })),
        setupMessageVersion: "v2-stable-runtime-permissions",
        chatgptSetupMessage: buildChatGptSetupMessage({
          apiBaseUrl: config.apiBaseUrl,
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

      const tokens = await prisma.agentToken.findMany({
        where: {
          userId: request.authUser.userId
        },
        include: {
          permissions: {
            include: {
              endpoint: {
                include: {
                  api: true
                }
              }
            }
          },
          _count: {
            select: {
              requests: true
            }
          }
        },
        orderBy: {
          createdAt: "desc"
        }
      })

      return tokens.map((token) => ({
        id: token.id,
        label: token.label,
        platform: token.platform,
        maxRequestsPerHour: token.maxRequestsPerHour,
        expiresAt: token.expiresAt,
        lastUsedAt: token.lastUsedAt,
        isRevoked: token.isRevoked,
        createdAt: token.createdAt,
        requestCount: token._count.requests,
        permissions: token.permissions.map((permission) => ({
          id: permission.id,
          endpointSlug: permission.endpoint.slug,
          apiSlug: permission.endpoint.api.slug,
          httpMethod: permission.endpoint.httpMethod,
          method: permission.endpoint.httpMethod ?? "ACTION",
          approvalMode: permission.approvalMode,
          expiresAt: permission.expiresAt
        }))
      }))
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
      const token = await prisma.agentToken.findUnique({
        where: { id },
        include: {
          permissions: {
            include: {
              endpoint: {
                include: {
                  api: true
                }
              }
            }
          },
          requests: {
            orderBy: {
              createdAt: "desc"
            },
            take: 20
          }
        }
      })

      if (!token || token.userId !== request.authUser.userId) {
        return reply.status(404).send({ message: "Token not found" })
      }

      return {
        id: token.id,
        token: token.token,
        label: token.label,
        platform: token.platform,
        maxRequestsPerHour: token.maxRequestsPerHour,
        expiresAt: token.expiresAt,
        lastUsedAt: token.lastUsedAt,
        isRevoked: token.isRevoked,
        createdAt: token.createdAt,
        permissions: token.permissions.map((permission) => ({
          id: permission.id,
          endpointId: permission.endpointId,
          endpointSlug: permission.endpoint.slug,
          endpointDescription: permission.endpoint.description,
          apiSlug: permission.endpoint.api.slug,
          apiName: permission.endpoint.api.name,
          httpMethod: permission.endpoint.httpMethod,
          method: permission.endpoint.httpMethod ?? "ACTION",
          approvalMode: permission.approvalMode,
          expiresAt: permission.expiresAt
        })),
        recentRequests: token.requests.map((request) => ({
          ...request,
          method: request.httpMethod ?? "ACTION",
          httpMethod: request.httpMethod
        })),
        setupMessageVersion: "v2-stable-runtime-permissions",
        chatgptSetupMessage: buildChatGptSetupMessage({
          apiBaseUrl: config.apiBaseUrl,
          tokenLabel: token.label
        })
      }
    }
  )

  app.delete(
    "/:id",
    {
      preHandler: [app.authenticate]
    },
    async (request, reply) => {
      if (!request.authUser) {
        return reply.status(401).send({ message: "Unauthorized" })
      }

      const { id } = request.params as { id: string }
      const token = await prisma.agentToken.findUnique({ where: { id } })

      if (!token || token.userId !== request.authUser.userId) {
        return reply.status(404).send({ message: "Token not found" })
      }

      await prisma.agentToken.update({
        where: { id },
        data: { isRevoked: true }
      })

      return { ok: true }
    }
  )

  app.put(
    "/:id",
    {
      preHandler: [app.authenticate]
    },
    async (request, reply) => {
      if (!request.authUser) {
        return reply.status(401).send({ message: "Unauthorized" })
      }

      const { id } = request.params as { id: string }
      const body = request.body as {
        label?: string | null
        platform?: string | null
        maxRequestsPerHour?: number | null
      }

      const token = await prisma.agentToken.findUnique({
        where: { id }
      })

      if (!token || token.userId !== request.authUser.userId) {
        return reply.status(404).send({ message: "Token not found" })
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
        updateData.platform = parseAgentPlatform(body.platform)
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

      const updated = await prisma.agentToken.update({
        where: { id },
        data: updateData
      })

      return {
        id: updated.id,
        label: updated.label,
        platform: updated.platform,
        maxRequestsPerHour: updated.maxRequestsPerHour,
        expiresAt: updated.expiresAt,
        lastUsedAt: updated.lastUsedAt,
        isRevoked: updated.isRevoked,
        createdAt: updated.createdAt
      }
    }
  )

  app.put(
    "/:id/permissions",
    {
      preHandler: [app.authenticate]
    },
    async (request, reply) => {
      if (!request.authUser) {
        return reply.status(401).send({ message: "Unauthorized" })
      }

      const { id } = request.params as { id: string }
      const body = request.body as {
        permissions?: {
          endpointId: string
          approvalMode: "AUTO" | "MANUAL" | "BLOCK"
          expiresAt?: string | null
        }[]
      }

      const token = await prisma.agentToken.findUnique({
        where: { id }
      })

      if (!token || token.userId !== request.authUser.userId) {
        return reply.status(404).send({ message: "Token not found" })
      }

      const permissions = body.permissions ?? []
      const endpointIds = [...new Set(permissions.map((permission) => permission.endpointId))]

      if (endpointIds.length) {
        const endpoints = await prisma.apiEndpoint.findMany({
          where: {
            id: {
              in: endpointIds
            }
          },
          select: {
            id: true,
            slug: true,
            validApprovalModes: true
          }
        })

        if (endpoints.length !== endpointIds.length) {
          return reply.status(400).send({ message: "One or more endpointIds are invalid" })
        }

        const invalidApprovalMode = findInvalidApprovalMode(permissions, endpoints)
        if (invalidApprovalMode) {
          return reply.status(400).send({
            message: "approvalMode is not allowed for endpoint",
            endpointId: invalidApprovalMode.endpointId,
            endpointSlug: invalidApprovalMode.endpointSlug,
            approvalMode: invalidApprovalMode.approvalMode,
            validApprovalModes: invalidApprovalMode.validApprovalModes
          })
        }
      }

      await prisma.$transaction(async (tx) => {
        await tx.agentPermission.deleteMany({
          where: {
            agentTokenId: id
          }
        })

        if (permissions.length) {
          await tx.agentPermission.createMany({
            data: permissions.map((permission) => ({
              agentTokenId: id,
              endpointId: permission.endpointId,
              approvalMode: permission.approvalMode,
              expiresAt: toDateOrNull(permission.expiresAt)
            }))
          })
        }
      })

      const updated = await prisma.agentToken.findUnique({
        where: { id },
        include: {
          permissions: {
            include: {
              endpoint: {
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
        permissions:
          updated?.permissions.map((permission) => ({
            id: permission.id,
            endpointId: permission.endpointId,
            endpointSlug: permission.endpoint.slug,
            apiSlug: permission.endpoint.api.slug,
            httpMethod: permission.endpoint.httpMethod,
            method: permission.endpoint.httpMethod ?? "ACTION",
            approvalMode: permission.approvalMode,
            expiresAt: permission.expiresAt
          })) ?? []
      }
    }
  )
}

export default tokenRoutes

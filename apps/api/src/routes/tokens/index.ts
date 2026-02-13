import type { FastifyPluginAsync } from "fastify"
import { prisma } from "@snip/db"
import { generateAgentToken } from "../../lib/tokenGen.js"

function toDateOrNull(value?: string | null): Date | null {
  if (!value) {
    return null
  }
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

function findInvalidApprovalMode(
  permissions: { endpointId: string; approvalMode: "AUTO" | "NOTIFY" | "BLOCK" }[],
  endpoints: { id: string; slug: string; validApprovalModes: ("AUTO" | "NOTIFY" | "BLOCK")[] }[]
):
  | {
      endpointId: string
      endpointSlug: string
      approvalMode: "AUTO" | "NOTIFY" | "BLOCK"
      validApprovalModes: ("AUTO" | "NOTIFY" | "BLOCK")[]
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
        expiresAt?: string | null
        permissions?: {
          endpointId: string
          approvalMode: "AUTO" | "NOTIFY" | "BLOCK"
          expiresAt?: string | null
        }[]
      }

      const label = body?.label?.trim()
      if (!label) {
        return reply.status(400).send({ message: "label is required" })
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
          platform: body.platform ?? null,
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
        expiresAt: created.expiresAt,
        lastUsedAt: created.lastUsedAt,
        isRevoked: created.isRevoked,
        createdAt: created.createdAt,
        permissions: created.permissions.map((permission) => ({
          id: permission.id,
          endpointId: permission.endpointId,
          endpointSlug: permission.endpoint.slug,
          apiSlug: permission.endpoint.api.slug,
          method: permission.endpoint.method,
          approvalMode: permission.approvalMode,
          expiresAt: permission.expiresAt
        }))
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
        expiresAt: token.expiresAt,
        lastUsedAt: token.lastUsedAt,
        isRevoked: token.isRevoked,
        createdAt: token.createdAt,
        requestCount: token._count.requests,
        permissions: token.permissions.map((permission) => ({
          id: permission.id,
          endpointSlug: permission.endpoint.slug,
          apiSlug: permission.endpoint.api.slug,
          method: permission.endpoint.method,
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
          method: permission.endpoint.method,
          approvalMode: permission.approvalMode,
          expiresAt: permission.expiresAt
        })),
        recentRequests: token.requests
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
      const body = request.body as { label?: string | null }

      const token = await prisma.agentToken.findUnique({
        where: { id }
      })

      if (!token || token.userId !== request.authUser.userId) {
        return reply.status(404).send({ message: "Token not found" })
      }

      const label = body.label?.trim()
      if (!label) {
        return reply.status(400).send({ message: "label is required" })
      }

      const updated = await prisma.agentToken.update({
        where: { id },
        data: { label }
      })

      return {
        id: updated.id,
        label: updated.label,
        platform: updated.platform,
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
          approvalMode: "AUTO" | "NOTIFY" | "BLOCK"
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
            method: permission.endpoint.method,
            approvalMode: permission.approvalMode,
            expiresAt: permission.expiresAt
          })) ?? []
      }
    }
  )
}

export default tokenRoutes

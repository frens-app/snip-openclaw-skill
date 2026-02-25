import type { FastifyPluginAsync } from "fastify"
import { prisma } from "@snip/db"

const activityRoutes: FastifyPluginAsync = async (app) => {
  app.get(
    "/",
    {
      preHandler: [app.authenticate]
    },
    async (request, reply) => {
      if (!request.authUser) {
        return reply.status(401).send({ message: "Unauthorized" })
      }

      const query = request.query as {
        limit?: string
        cursor?: string
        result?:
          | "PENDING_USER_APPROVAL"
          | "PENDING_EXECUTION"
          | "SUCCESS"
          | "USER_DECLINED"
          | "NO_PERMISSION"
          | "BLOCKED"
          | "RATE_LIMITED"
          | "EXPIRED"
          | "UNSUPPORTED_OPERATION"
          | "UPSTREAM_ERROR"
          | "UPSTREAM_AUTH_EXPIRED"
          | "TIMEOUT"
      }

      const parsedLimit = Number(query.limit ?? 25)
      const limit = Number.isFinite(parsedLimit) ? Math.min(Math.max(parsedLimit, 1), 100) : 25

      const requests = await prisma.operationRequest.findMany({
        where: {
          ...(query.result ? { result: query.result } : {}),
          agentClient: {
            userId: request.authUser.userId
          }
        },
        include: {
          agentClient: {
            select: {
              id: true,
              label: true,
              platform: true
            }
          },
          approvalRequest: {
            select: {
              id: true,
              status: true,
              respondedAt: true,
              expiresAt: true
            }
          }
        },
        orderBy: {
          createdAt: "desc"
        },
        take: limit,
        ...(query.cursor
          ? {
              skip: 1,
              cursor: {
                id: query.cursor
              }
            }
          : {})
      })

      return {
        data: requests.map((item) => ({
          ...item,
          method: item.httpMethod ?? "ACTION",
          httpMethod: item.httpMethod
        })),
        nextCursor: requests.length === limit ? requests.at(-1)?.id ?? null : null
      }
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

      const item = await prisma.operationRequest.findUnique({
        where: { id },
        include: {
          agentClient: true,
          approvalRequest: true
        }
      })

      if (!item || item.agentClient.userId !== request.authUser.userId) {
        return reply.status(404).send({ message: "Activity item not found" })
      }

      return {
        ...item,
        method: item.httpMethod ?? "ACTION",
        httpMethod: item.httpMethod
      }
    }
  )
}

export default activityRoutes

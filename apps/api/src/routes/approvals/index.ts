import type { FastifyPluginAsync } from "fastify"
import { prisma } from "@snip/db"

const approvalRoutes: FastifyPluginAsync = async (app) => {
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
        status?: "PENDING" | "APPROVED" | "DENIED" | "EXPIRED"
        limit?: string
        cursor?: string
      }

      const parsedLimit = Number(query.limit ?? 25)
      const limit = Number.isFinite(parsedLimit) ? Math.min(Math.max(parsedLimit, 1), 100) : 25
      const approvals = await prisma.approvalRequest.findMany({
        where: {
          userId: request.authUser.userId,
          ...(query.status ? { status: query.status } : {})
        },
        include: {
          proxiedRequest: {
            include: {
              agentToken: true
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
        data: approvals,
        nextCursor: approvals.length === limit ? approvals.at(-1)?.id ?? null : null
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
      const approval = await prisma.approvalRequest.findUnique({
        where: { id },
        include: {
          proxiedRequest: {
            include: {
              agentToken: true
            }
          }
        }
      })

      if (!approval || approval.userId !== request.authUser.userId) {
        return reply.status(404).send({ message: "Approval request not found" })
      }

      return approval
    }
  )

  app.post(
    "/:id/respond",
    {
      preHandler: [app.authenticate]
    },
    async (request, reply) => {
      if (!request.authUser) {
        return reply.status(401).send({ message: "Unauthorized" })
      }

      const { id } = request.params as { id: string }
      const body = request.body as { decision?: "APPROVED" | "DENIED" }

      if (!body?.decision || !["APPROVED", "DENIED"].includes(body.decision)) {
        return reply.status(400).send({ message: "decision must be APPROVED or DENIED" })
      }

      const approval = await prisma.approvalRequest.findUnique({
        where: { id }
      })

      if (!approval || approval.userId !== request.authUser.userId) {
        return reply.status(404).send({ message: "Approval request not found" })
      }

      if (approval.status !== "PENDING") {
        return reply.status(409).send({ message: "Approval request is already resolved" })
      }

      if (approval.expiresAt <= new Date()) {
        const expired = await prisma.approvalRequest.update({
          where: { id },
          data: {
            status: "EXPIRED"
          }
        })

        await prisma.proxiedRequest.update({
          where: {
            id: approval.proxiedRequestId
          },
          data: {
            result: "TIMEOUT",
            resultReason: "User did not respond to approval request within 90 seconds"
          }
        })

        return reply.status(410).send(expired)
      }

      const updated = await prisma.approvalRequest.update({
        where: { id },
        data: {
          status: body.decision,
          respondedAt: new Date()
        }
      })

      if (body.decision === "DENIED") {
        await prisma.proxiedRequest.update({
          where: {
            id: approval.proxiedRequestId
          },
          data: {
            result: "USER_DECLINED",
            resultReason: "The user denied the approval request"
          }
        })
      }

      return updated
    }
  )
}

export default approvalRoutes

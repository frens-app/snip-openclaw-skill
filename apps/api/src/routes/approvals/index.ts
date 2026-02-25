import type { FastifyPluginAsync } from "fastify"
import { DevicePlatform, prisma, Prisma } from "@snip/db"
import { triggerProxyRequestExecution } from "../../services/proxy.service.js"
import { getApprovalCapability } from "../../services/approval-capability.service.js"

function withMethodAliasesForApproval(approval: any) {
  const proxiedRequest = approval.proxiedRequest ?? null
  const endpointContractKey =
    proxiedRequest?.endpoint?.api?.slug && proxiedRequest?.endpoint?.slug
      ? `${proxiedRequest.endpoint.api.slug}:${proxiedRequest.endpoint.slug}`
      : null

  return {
    ...approval,
    endpointContractKey,
    method: proxiedRequest?.httpMethod ?? "ACTION",
    proxiedRequest: proxiedRequest
      ? {
          ...proxiedRequest,
          endpointContractKey,
          method: proxiedRequest.httpMethod ?? "ACTION"
        }
      : proxiedRequest
  }
}

function withCapabilityMetadata(approval: any, devicePlatform: DevicePlatform | null) {
  const capability = getApprovalCapability(approval, devicePlatform)
  return {
    ...withMethodAliasesForApproval(approval),
    canApproveOnThisDevice: capability.canApproveOnThisDevice,
    approvalUnavailableReason: capability.approvalUnavailableReason
  }
}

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
      const currentDevice = await prisma.userDevice.findUnique({
        where: { id: request.authUser.userDeviceId },
        select: { platform: true }
      })
      const approvals = await prisma.approvalRequest.findMany({
        where: {
          userId: request.authUser.userId,
          ...(query.status ? { status: query.status } : {})
        },
        include: {
          proxiedRequest: {
            include: {
              agentToken: true,
              endpoint: {
                include: {
                  api: true
                }
              }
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
        data: approvals.map((approval) => withCapabilityMetadata(approval, currentDevice?.platform ?? null)),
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

      const currentDevice = await prisma.userDevice.findUnique({
        where: { id: request.authUser.userDeviceId },
        select: { platform: true }
      })

      const { id } = request.params as { id: string }
      const approval = await prisma.approvalRequest.findUnique({
        where: { id },
        include: {
          proxiedRequest: {
            include: {
              agentToken: true,
              endpoint: {
                include: {
                  api: true
                }
              }
            }
          }
        }
      })

      if (!approval || approval.userId !== request.authUser.userId) {
        return reply.status(404).send({ message: "Approval request not found" })
      }

      return withCapabilityMetadata(approval, currentDevice?.platform ?? null)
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
        where: { id },
        include: {
          proxiedRequest: {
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

      if (!approval || approval.userId !== request.authUser.userId) {
        return reply.status(404).send({ message: "Approval request not found" })
      }

      if (approval.status !== "PENDING") {
        return reply.status(409).send({ message: "Approval request is already resolved" })
      }

      const currentDevice = await prisma.userDevice.findUnique({
        where: { id: request.authUser.userDeviceId },
        select: { platform: true }
      })
      const capability = getApprovalCapability(approval, currentDevice?.platform ?? null)
      if (body.decision === "APPROVED" && !capability.canApproveOnThisDevice) {
        return reply.status(409).send({
          message: capability.approvalUnavailableReason ?? "This request cannot be approved on this device",
          code: "approval_not_available_on_device"
        })
      }

      if (approval.expiresAt <= new Date()) {
        const expired = await prisma.approvalRequest.update({
          where: { id },
          data: {
            status: "EXPIRED",
            respondedBySessionId: request.authUser.sessionId
          }
        })

        await prisma.proxiedRequest.update({
          where: {
            id: approval.proxiedRequestId
          },
          data: {
            result: "TIMEOUT",
            resultReason: "User did not respond to approval request within 90 seconds",
            approvedBySessionId: request.authUser.sessionId
          }
        })

        return reply.status(410).send(expired)
      }

      const updateData: Prisma.ApprovalRequestUncheckedUpdateInput = {
        status: body.decision,
        respondedAt: new Date(),
        respondedBySessionId: request.authUser.sessionId
      }

      const updated = await prisma.approvalRequest.update({
        where: { id },
        data: updateData
      })

      if (body.decision === "DENIED") {
        await prisma.proxiedRequest.update({
          where: {
            id: approval.proxiedRequestId
          },
          data: {
            result: "USER_DECLINED",
            resultReason: "The user denied the approval request",
            approvedBySessionId: request.authUser.sessionId
          }
        })
      } else {
        await prisma.proxiedRequest.update({
          where: {
            id: approval.proxiedRequestId
          },
          data: {
            result: "PENDING_EXECUTION",
            resultReason: "Pending execution",
            approvedBySessionId: request.authUser.sessionId
          }
        })

        triggerProxyRequestExecution(approval.proxiedRequestId)
      }

      return updated
    }
  )

  app.post(
    "/:id/device-result",
    {
      preHandler: [app.authenticate]
    },
    async (request, reply) => {
      if (!request.authUser) {
        return reply.status(401).send({ message: "Unauthorized" })
      }

      const { id } = request.params as { id: string }
      const body = (request.body ?? {}) as {
        result?: "SUCCESS" | "UPSTREAM_ERROR"
        resultReason?: string
        requestUrl?: string
        responseBodyJson?: string
      }

      if (!body.result || !["SUCCESS", "UPSTREAM_ERROR"].includes(body.result)) {
        return reply.status(400).send({ message: "result must be SUCCESS or UPSTREAM_ERROR" })
      }

      const approval = await prisma.approvalRequest.findUnique({
        where: { id },
        include: {
          proxiedRequest: {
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

      if (!approval || approval.userId !== request.authUser.userId) {
        return reply.status(404).send({ message: "Approval request not found" })
      }

      if (approval.status !== "PENDING") {
        return reply.status(409).send({ message: "Approval request is already resolved" })
      }

      if (
        approval.proxiedRequest.autoExecutionTargetUserDeviceId &&
        approval.proxiedRequest.autoExecutionTargetUserDeviceId !== request.authUser.userDeviceId
      ) {
        return reply.status(403).send({ message: "This request is targeted to a different user device" })
      }

      const durationMs = Math.max(Date.now() - approval.proxiedRequest.createdAt.getTime(), 0)
      const proxiedUpdateData: Prisma.ProxiedRequestUncheckedUpdateInput = {
        result: body.result,
        resultReason:
          body.resultReason?.trim() ||
          (body.result === "SUCCESS"
            ? "Request completed on iOS device"
            : "iOS device execution failed"),
        durationMs,
        approvedBySessionId: request.authUser.sessionId,
        executedBySessionId: request.authUser.sessionId
      }

      if (body.requestUrl?.trim()) {
        proxiedUpdateData.requestUrl = body.requestUrl.trim()
      }

      if (body.responseBodyJson?.trim()) {
        try {
          proxiedUpdateData.responseBody = JSON.parse(body.responseBodyJson) as Prisma.InputJsonValue
        } catch {
          return reply.status(400).send({ message: "responseBodyJson must be valid JSON" })
        }
      }

      const [, updatedApproval] = await prisma.$transaction([
        prisma.proxiedRequest.update({
          where: { id: approval.proxiedRequestId },
          data: proxiedUpdateData
        }),
        prisma.approvalRequest.update({
          where: { id },
          data: {
            status: "APPROVED",
            respondedAt: new Date(),
            respondedBySessionId: request.authUser.sessionId
          }
        })
      ])

      return updatedApproval
    }
  )
}

export default approvalRoutes

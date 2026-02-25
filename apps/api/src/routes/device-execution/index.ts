import type { FastifyPluginAsync } from "fastify"
import { prisma, Prisma } from "@snip/db"

const deviceExecutionRoutes: FastifyPluginAsync = async (app) => {
  app.get(
    "/requests/:requestId",
    {
      preHandler: [app.authenticate]
    },
    async (request, reply) => {
      if (!request.authUser) {
        return reply.status(401).send({ message: "Unauthorized" })
      }

      const { requestId } = request.params as { requestId: string }
      app.log.info(
        {
          requestId,
          userId: request.authUser.userId,
          userDeviceId: request.authUser.userDeviceId
        },
        "device-execution GET received"
      )

      const proxiedRequest = await prisma.proxiedRequest.findUnique({
        where: { id: requestId },
        include: {
          agentToken: {
            select: {
              userId: true
            }
          },
          endpoint: {
            include: {
              api: {
                select: {
                  slug: true,
                  defaultExecutionLocation: true
                }
              }
            }
          }
        }
      })

      if (!proxiedRequest || proxiedRequest.agentToken.userId !== request.authUser.userId) {
        app.log.warn(
          {
            requestId,
            userId: request.authUser.userId,
            userDeviceId: request.authUser.userDeviceId
          },
          "device-execution GET denied: request not found for user"
        )
        return reply.status(404).send({ message: "Device execution request not found" })
      }

      if (proxiedRequest.result !== "PENDING_EXECUTION") {
        app.log.info(
          {
            requestId,
            result: proxiedRequest.result,
            userDeviceId: request.authUser.userDeviceId
          },
          "device-execution GET denied: request not pending"
        )
        return reply.status(409).send({ message: "Device execution request is no longer pending" })
      }

      if (
        !proxiedRequest.autoExecutionTargetUserDeviceId ||
        proxiedRequest.autoExecutionTargetUserDeviceId !== request.authUser.userDeviceId
      ) {
        app.log.warn(
          {
            requestId,
            targetUserDeviceId: proxiedRequest.autoExecutionTargetUserDeviceId ?? null,
            callerUserDeviceId: request.authUser.userDeviceId
          },
          "device-execution GET denied: wrong target device"
        )
        return reply.status(403).send({ message: "This request is targeted to a different user device" })
      }

      const endpoint = proxiedRequest.endpoint
      if (!endpoint) {
        app.log.warn(
          {
            requestId
          },
          "device-execution GET denied: endpoint metadata missing"
        )
        return reply.status(409).send({ message: "Device execution metadata is unavailable for this request" })
      }

      const executionLocation = endpoint.executionLocation ?? endpoint.api.defaultExecutionLocation
      if (executionLocation !== "IOS_DEVICE") {
        app.log.warn(
          {
            requestId,
            executionLocation
          },
          "device-execution GET denied: request is not iOS device execution"
        )
        return reply.status(409).send({ message: "This request does not execute on iOS devices" })
      }

      app.log.info(
        {
          requestId,
          endpointContractKey: `${endpoint.api.slug}:${endpoint.slug}`,
          userDeviceId: request.authUser.userDeviceId
        },
        "device-execution GET returning execution payload"
      )

      return {
        requestId: proxiedRequest.id,
        requestUrl: proxiedRequest.requestUrl,
        method: proxiedRequest.httpMethod ?? "ACTION",
        requestBody: (proxiedRequest.requestBody as Record<string, unknown> | null) ?? null,
        endpointContractKey: `${endpoint.api.slug}:${endpoint.slug}`
      }
    }
  )

  app.post(
    "/requests/:requestId/result",
    {
      preHandler: [app.authenticate]
    },
    async (request, reply) => {
      if (!request.authUser) {
        return reply.status(401).send({ message: "Unauthorized" })
      }

      const { requestId } = request.params as { requestId: string }
      const body = (request.body ?? {}) as {
        result?: "SUCCESS" | "UPSTREAM_ERROR"
        resultReason?: string
        requestUrl?: string
        responseBodyJson?: string
      }

      if (!body.result || !["SUCCESS", "UPSTREAM_ERROR"].includes(body.result)) {
        return reply.status(400).send({ message: "result must be SUCCESS or UPSTREAM_ERROR" })
      }

      app.log.info(
        {
          requestId,
          submittedResult: body.result,
          userId: request.authUser.userId,
          userDeviceId: request.authUser.userDeviceId
        },
        "device-execution POST result received"
      )

      const proxiedRequest = await prisma.proxiedRequest.findUnique({
        where: { id: requestId },
        include: {
          agentToken: {
            select: {
              userId: true
            }
          },
          endpoint: {
            include: {
              api: {
                select: {
                  defaultExecutionLocation: true
                }
              }
            }
          }
        }
      })

      if (!proxiedRequest || proxiedRequest.agentToken.userId !== request.authUser.userId) {
        app.log.warn(
          {
            requestId,
            userId: request.authUser.userId
          },
          "device-execution POST denied: request not found for user"
        )
        return reply.status(404).send({ message: "Device execution request not found" })
      }

      if (
        !proxiedRequest.autoExecutionTargetUserDeviceId ||
        proxiedRequest.autoExecutionTargetUserDeviceId !== request.authUser.userDeviceId
      ) {
        app.log.warn(
          {
            requestId,
            targetUserDeviceId: proxiedRequest.autoExecutionTargetUserDeviceId ?? null,
            callerUserDeviceId: request.authUser.userDeviceId
          },
          "device-execution POST denied: wrong target device"
        )
        return reply.status(403).send({ message: "This request is targeted to a different user device" })
      }

      const endpoint = proxiedRequest.endpoint
      if (!endpoint) {
        app.log.warn(
          {
            requestId
          },
          "device-execution POST denied: endpoint metadata missing"
        )
        return reply.status(409).send({ message: "Device execution metadata is unavailable for this request" })
      }

      const executionLocation = endpoint.executionLocation ?? endpoint.api.defaultExecutionLocation
      if (executionLocation !== "IOS_DEVICE") {
        app.log.warn(
          {
            requestId,
            executionLocation
          },
          "device-execution POST denied: request is not iOS device execution"
        )
        return reply.status(409).send({ message: "This request does not execute on iOS devices" })
      }

      if (proxiedRequest.result !== "PENDING_EXECUTION") {
        app.log.info(
          {
            requestId,
            existingResult: proxiedRequest.result
          },
          "device-execution POST ignored: request already terminal"
        )
        return {
          requestId: proxiedRequest.id,
          result: proxiedRequest.result,
          resultReason: proxiedRequest.resultReason
        }
      }

      const updateData: Prisma.ProxiedRequestUncheckedUpdateInput = {
        result: body.result,
        resultReason:
          body.resultReason?.trim() ||
          (body.result === "SUCCESS"
            ? "Request completed on iOS device"
            : "iOS device execution failed"),
        durationMs: Math.max(Date.now() - proxiedRequest.createdAt.getTime(), 0),
        executedBySessionId: request.authUser.sessionId
      }

      if (body.requestUrl?.trim()) {
        updateData.requestUrl = body.requestUrl.trim()
      }

      if (body.responseBodyJson?.trim()) {
        try {
          updateData.responseBody = JSON.parse(body.responseBodyJson) as Prisma.InputJsonValue
        } catch {
          return reply.status(400).send({ message: "responseBodyJson must be valid JSON" })
        }
      }

      const updated = await prisma.proxiedRequest.updateMany({
        where: {
          id: proxiedRequest.id,
          result: "PENDING_EXECUTION"
        },
        data: updateData
      })

      if (updated.count === 0) {
        const latest = await prisma.proxiedRequest.findUnique({
          where: { id: proxiedRequest.id },
          select: {
            id: true,
            result: true,
            resultReason: true
          }
        })

        app.log.info(
          {
            requestId,
            latestResult: latest?.result ?? proxiedRequest.result
          },
          "device-execution POST race: request already resolved by another writer"
        )

        return {
          requestId: latest?.id ?? proxiedRequest.id,
          result: latest?.result ?? proxiedRequest.result,
          resultReason: latest?.resultReason ?? proxiedRequest.resultReason
        }
      }

      app.log.info(
        {
          requestId,
          result: body.result
        },
        "device-execution POST stored terminal result"
      )

      return {
        requestId: proxiedRequest.id,
        result: body.result,
        resultReason: updateData.resultReason
      }
    }
  )
}

export default deviceExecutionRoutes

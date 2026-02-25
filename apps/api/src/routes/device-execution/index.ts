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

      const operationRequest = await prisma.operationRequest.findUnique({
        where: { id: requestId },
        include: {
          agentClient: {
            select: {
              userId: true
            }
          },
          operation: {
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

      if (!operationRequest || operationRequest.agentClient.userId !== request.authUser.userId) {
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

      if (operationRequest.result !== "PENDING_EXECUTION") {
        app.log.info(
          {
            requestId,
            result: operationRequest.result,
            userDeviceId: request.authUser.userDeviceId
          },
          "device-execution GET denied: request not pending"
        )
        return reply.status(409).send({ message: "Device execution request is no longer pending" })
      }

      if (
        !operationRequest.autoExecutionTargetUserDeviceId ||
        operationRequest.autoExecutionTargetUserDeviceId !== request.authUser.userDeviceId
      ) {
        app.log.warn(
          {
            requestId,
            targetUserDeviceId: operationRequest.autoExecutionTargetUserDeviceId ?? null,
            callerUserDeviceId: request.authUser.userDeviceId
          },
          "device-execution GET denied: wrong target device"
        )
        return reply.status(403).send({ message: "This request is targeted to a different user device" })
      }

      const operation = operationRequest.operation
      if (!operation) {
        app.log.warn(
          {
            requestId
          },
          "device-execution GET denied: operation metadata missing"
        )
        return reply.status(409).send({ message: "Device execution metadata is unavailable for this request" })
      }

      const executionLocation = operation.executionLocation ?? operation.api.defaultExecutionLocation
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
          operationKey: operation.key,
          userDeviceId: request.authUser.userDeviceId
        },
        "device-execution GET returning execution payload"
      )

      return {
        requestId: operationRequest.id,
        requestUrl: operationRequest.requestUrl,
        method: operationRequest.httpMethod ?? null,
        requestBody: (operationRequest.requestBody as Record<string, unknown> | null) ?? null,
        operationKey: operation.key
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
        result?: "SUCCESS" | "UNSUPPORTED_OPERATION" | "UPSTREAM_ERROR"
        resultReason?: string
        requestUrl?: string
        responseBodyJson?: string
      }

      if (!body.result || !["SUCCESS", "UNSUPPORTED_OPERATION", "UPSTREAM_ERROR"].includes(body.result)) {
        return reply
          .status(400)
          .send({ message: "result must be SUCCESS, UNSUPPORTED_OPERATION, or UPSTREAM_ERROR" })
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

      const operationRequest = await prisma.operationRequest.findUnique({
        where: { id: requestId },
        include: {
          agentClient: {
            select: {
              userId: true
            }
          },
          operation: {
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

      if (!operationRequest || operationRequest.agentClient.userId !== request.authUser.userId) {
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
        !operationRequest.autoExecutionTargetUserDeviceId ||
        operationRequest.autoExecutionTargetUserDeviceId !== request.authUser.userDeviceId
      ) {
        app.log.warn(
          {
            requestId,
            targetUserDeviceId: operationRequest.autoExecutionTargetUserDeviceId ?? null,
            callerUserDeviceId: request.authUser.userDeviceId
          },
          "device-execution POST denied: wrong target device"
        )
        return reply.status(403).send({ message: "This request is targeted to a different user device" })
      }

      const operation = operationRequest.operation
      if (!operation) {
        app.log.warn(
          {
            requestId
          },
          "device-execution POST denied: operation metadata missing"
        )
        return reply.status(409).send({ message: "Device execution metadata is unavailable for this request" })
      }

      const executionLocation = operation.executionLocation ?? operation.api.defaultExecutionLocation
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

      if (operationRequest.result !== "PENDING_EXECUTION") {
        app.log.info(
          {
            requestId,
            existingResult: operationRequest.result
          },
          "device-execution POST ignored: request already terminal"
        )
        return {
          requestId: operationRequest.id,
          result: operationRequest.result,
          resultReason: operationRequest.resultReason
        }
      }

      const updateData: Prisma.OperationRequestUncheckedUpdateInput = {
        result: body.result,
        resultReason:
          body.resultReason?.trim() ||
          (body.result === "SUCCESS"
            ? "Request completed on iOS device"
            : body.result === "UNSUPPORTED_OPERATION"
              ? "Operation key is not supported by this app version"
              : "iOS device execution failed"),
        durationMs: Math.max(Date.now() - operationRequest.createdAt.getTime(), 0),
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

      const updated = await prisma.operationRequest.updateMany({
        where: {
          id: operationRequest.id,
          result: "PENDING_EXECUTION"
        },
        data: updateData
      })

      if (updated.count === 0) {
        const latest = await prisma.operationRequest.findUnique({
          where: { id: operationRequest.id },
          select: {
            id: true,
            result: true,
            resultReason: true
          }
        })

        app.log.info(
          {
            requestId,
            latestResult: latest?.result ?? operationRequest.result
          },
          "device-execution POST race: request already resolved by another writer"
        )

        return {
          requestId: latest?.id ?? operationRequest.id,
          result: latest?.result ?? operationRequest.result,
          resultReason: latest?.resultReason ?? operationRequest.resultReason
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
        requestId: operationRequest.id,
        result: body.result,
        resultReason: updateData.resultReason
      }
    }
  )
}

export default deviceExecutionRoutes

import type { FastifyPluginAsync } from "fastify"
import { ENDPOINT_CONTRACTS } from "@snip/api-contracts"
import { extractBearerToken } from "../../services/proxy.service.js"
import {
  getOperationRequestTracking,
  pollOperationRequest,
  submitOperationRequest
} from "../../services/operation-v3.service.js"

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

const operationRequestsV3Routes: FastifyPluginAsync = async (app) => {
  for (const contract of ENDPOINT_CONTRACTS) {
    const submitPath = `/${contract.apiSlug}/${contract.endpointSlug}`
    app.post(submitPath, async (request, reply) => {
      const agentToken = extractBearerToken(request.headers.authorization)
      if (!agentToken) {
        return reply.status(401).send({ message: "Missing or invalid bearer token" })
      }

      app.log.info(
        {
          route: submitPath,
          operationKey: contract.key
        },
        "operation-v3 submit route invoked"
      )

      const envelope = isRecord(request.body)
        ? {
            ...request.body,
            operationKey: contract.key
          }
        : {
            operationKey: contract.key,
            input: request.body
          }
      const result = await submitOperationRequest(agentToken, envelope)
      return reply.status(result.statusCode).send(result.payload)
    })
  }

  app.get("/:requestId", async (request, reply) => {
    const agentToken = extractBearerToken(request.headers.authorization)
    if (!agentToken) {
      return reply.status(401).send({ message: "Missing or invalid bearer token" })
    }

    const { requestId } = request.params as { requestId: string }
    const result = await pollOperationRequest(agentToken, requestId)
    if (result.unauthorized) {
      return reply.status(401).send({ message: "Missing or invalid bearer token" })
    }

    if (!result.response) {
      return reply.status(404).send({ message: "Operation request not found or expired" })
    }

    return reply.send(result.response)
  })

  app.get("/:requestId/tracking", async (request, reply) => {
    const agentToken = extractBearerToken(request.headers.authorization)
    if (!agentToken) {
      return reply.status(401).send({ message: "Missing or invalid bearer token" })
    }

    const { requestId } = request.params as { requestId: string }
    const result = await getOperationRequestTracking(agentToken, requestId)
    if (result.unauthorized) {
      app.log.warn({ requestId }, "operation-v3 tracking unauthorized")
      return reply.status(401).send({ message: "Missing or invalid bearer token" })
    }

    if (!result.tracking) {
      app.log.warn({ requestId }, "operation-v3 tracking request not found")
      return reply.status(404).send({ message: "Operation request not found or expired" })
    }

    app.log.info(
      {
        requestId,
        status: result.tracking.status
      },
      "operation-v3 tracking responded"
    )

    return reply.send(result.tracking)
  })
}

export default operationRequestsV3Routes

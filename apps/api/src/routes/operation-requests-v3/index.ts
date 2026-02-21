import type { FastifyPluginAsync } from "fastify"
import { extractBearerToken } from "../../services/proxy.service.js"
import { pollOperationRequest, submitOperationRequest } from "../../services/operation-v3.service.js"

const operationRequestsV3Routes: FastifyPluginAsync = async (app) => {
  app.post("/", async (request, reply) => {
    const agentToken = extractBearerToken(request.headers.authorization)
    if (!agentToken) {
      return reply.status(401).send({ message: "Missing or invalid bearer token" })
    }

    const result = await submitOperationRequest(agentToken, request.body)
    return reply.status(result.statusCode).send(result.payload)
  })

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
}

export default operationRequestsV3Routes

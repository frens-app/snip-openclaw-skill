import type { FastifyPluginAsync } from "fastify"
import { extractBearerToken } from "../../services/proxy.service.js"
import { getOperationDetailForToken, listOperationsForToken } from "../../services/operation-v3.service.js"

const operationsV3Routes: FastifyPluginAsync = async (app) => {
  app.get("/", async (request, reply) => {
    const agentBearerToken = extractBearerToken(request.headers.authorization)
    if (!agentBearerToken) {
      return reply.status(401).send({ message: "Missing or invalid bearer token" })
    }

    const catalog = await listOperationsForToken(agentBearerToken)
    if (!catalog) {
      return reply.status(404).send({ message: "Agent credential not found or expired" })
    }

    return reply.send(catalog)
  })

  app.get("/:operationKey", async (request, reply) => {
    const agentBearerToken = extractBearerToken(request.headers.authorization)
    if (!agentBearerToken) {
      return reply.status(401).send({ message: "Missing or invalid bearer token" })
    }

    const { operationKey } = request.params as { operationKey: string }
    const result = await getOperationDetailForToken(agentBearerToken, decodeURIComponent(operationKey))
    return reply.status(result.statusCode).send(result.payload)
  })
}

export default operationsV3Routes

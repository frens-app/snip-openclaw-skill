import type { FastifyPluginAsync } from "fastify"
import type { ProxyRequest } from "@snip/shared"
import {
  extractBearerToken,
  getAgentPermissions,
  processProxyRequest
} from "../../services/proxy.service.js"

const proxyRoutes: FastifyPluginAsync = async (app) => {
  app.post("/", async (request, reply) => {
    const agentToken = extractBearerToken(request.headers.authorization)
    if (!agentToken) {
      return reply.status(401).send({ message: "Missing or invalid bearer token" })
    }

    const body = request.body as ProxyRequest
    if (!body?.endpoint) {
      return reply.status(400).send({ message: "endpoint is required" })
    }

    const response = await processProxyRequest(agentToken, body)
    return reply.send(response)
  })

  app.get("/permissions", async (request, reply) => {
    const agentToken = extractBearerToken(request.headers.authorization)
    if (!agentToken) {
      return reply.status(401).send({ message: "Missing or invalid bearer token" })
    }

    const permissions = await getAgentPermissions(agentToken)
    if (!permissions) {
      return reply.status(404).send({ message: "Agent token not found or expired" })
    }

    return permissions
  })
}

export default proxyRoutes

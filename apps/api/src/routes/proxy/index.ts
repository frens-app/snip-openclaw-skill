import type { FastifyPluginAsync } from "fastify"
import type { ProxyRequest } from "@snip/shared"
import {
  createProxyRequest,
  extractBearerToken,
  getProxyRequestResult,
  getAgentPermissions,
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

    const created = await createProxyRequest(agentToken, body)
    if (!created.response) {
      return reply.status(created.errorStatus ?? 500).send({
        message: created.errorMessage ?? "Failed to create proxy request"
      })
    }

    return reply.send(created.response)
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

    return reply.send(permissions)
  })

  app.get("/:requestId", async (request, reply) => {
    const agentToken = extractBearerToken(request.headers.authorization)
    if (!agentToken) {
      return reply.status(401).send({ message: "Missing or invalid bearer token" })
    }

    const { requestId } = request.params as { requestId: string }
    const result = await getProxyRequestResult(agentToken, requestId)
    if (result.unauthorized) {
      return reply.status(401).send({ message: "Missing or invalid bearer token" })
    }

    if (!result.response) {
      return reply.status(404).send({ message: "Proxy request not found or expired" })
    }

    return reply.send(result.response)
  })
}

export default proxyRoutes

import type { FastifyPluginAsync } from "fastify"
import {
  validateProxySubmitRequestV2,
} from "@snip/api-contracts/runtime"
import {
  createProxyRequest,
  extractBearerToken,
  getAgentPermissions,
  getProxyRequestResult,
} from "../../services/proxy.service.js"

const proxyV2Routes: FastifyPluginAsync = async (app) => {
  app.post("/", async (request, reply) => {
    const agentToken = extractBearerToken(request.headers.authorization)
    if (!agentToken) {
      return reply.status(401).send({ message: "Missing or invalid bearer token" })
    }

    const validation = validateProxySubmitRequestV2(request.body)
    if (!validation.success) {
      return reply.status(400).send({
        code: "validation_error",
        details: validation.details,
      })
    }

    const { envelope, query, body } = validation.data

    const created = await createProxyRequest(agentToken, {
      endpoint: envelope.endpoint,
      method: envelope.method,
      ...(query ? { query: query as Record<string, string | number | boolean> } : {}),
      ...(body ? { body: body as Record<string, unknown> } : {}),
      ...(envelope.threadId !== undefined ? { threadId: envelope.threadId } : {}),
      ...(envelope.threadType !== undefined ? { threadType: envelope.threadType } : {}),
    })

    if (!created.response) {
      return reply.status(created.errorStatus ?? 500).send({
        message: created.errorMessage ?? "Failed to create proxy request",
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

export default proxyV2Routes

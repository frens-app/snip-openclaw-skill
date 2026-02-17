import "fastify"
import type { FastifyReply, FastifyRequest } from "fastify"

declare module "fastify" {
  interface FastifyRequest {
    authUser?: {
      userId: string
      email: string
      sessionId: string
      userDeviceId: string
      jti: string
    }
  }

  interface FastifyInstance {
    authenticate: (request: FastifyRequest, reply: FastifyReply) => Promise<void>
  }
}

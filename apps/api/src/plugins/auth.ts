import fp from "fastify-plugin"
import jwt from "@fastify/jwt"
import { prisma } from "@snip/db"
import { config } from "../config.js"

export type AccessTokenPayload = {
  uid: string
  sid: string
  did: string
  email: string
  jti: string
}

export default fp(async (app) => {
  await app.register(jwt, {
    secret: config.accessTokenSecret
  })

  app.decorate("authenticate", async (request, reply) => {
    try {
      const payload = await request.jwtVerify<AccessTokenPayload>()

      const session = await prisma.authSession.findUnique({
        where: {
          id: payload.sid
        },
        select: {
          id: true,
          userId: true,
          userDeviceId: true,
          revokedAt: true,
          expiresAt: true,
          currentAccessJti: true
        }
      })

      const now = new Date()
      const isInvalidSession =
        !session ||
        session.userId !== payload.uid ||
        session.userDeviceId !== payload.did ||
        session.revokedAt !== null ||
        session.expiresAt <= now ||
        session.currentAccessJti !== payload.jti

      if (isInvalidSession) {
        return reply.status(401).send({ message: "Unauthorized" })
      }

      request.authUser = {
        userId: payload.uid,
        email: payload.email,
        sessionId: payload.sid,
        userDeviceId: payload.did,
        jti: payload.jti
      }
    } catch {
      reply.status(401).send({ message: "Unauthorized" })
    }
  })
})

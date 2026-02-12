import fp from "fastify-plugin"
import jwt from "@fastify/jwt"
import { config } from "../config.js"

type UserJwtPayload = {
  userId: string
  email: string
}

export default fp(async (app) => {
  await app.register(jwt, {
    secret: config.sessionSecret
  })

  app.decorate("authenticate", async (request, reply) => {
    try {
      const payload = await request.jwtVerify<UserJwtPayload>()
      request.authUser = {
        userId: payload.userId,
        email: payload.email
      }
    } catch {
      reply.status(401).send({ message: "Unauthorized" })
    }
  })
})

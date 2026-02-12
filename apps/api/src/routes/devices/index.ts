import type { FastifyPluginAsync } from "fastify"
import { prisma } from "@snip/db"

const deviceRoutes: FastifyPluginAsync = async (app) => {
  app.post(
    "/register",
    {
      preHandler: [app.authenticate]
    },
    async (request, reply) => {
      if (!request.authUser) {
        return reply.status(401).send({ message: "Unauthorized" })
      }

      const body = request.body as { name?: string; expoPushToken?: string }
      if (!body?.name) {
        return reply.status(400).send({ message: "name is required" })
      }

      const device = await prisma.device.create({
        data: {
          userId: request.authUser.userId,
          name: body.name.trim(),
          expoPushToken: body.expoPushToken?.trim() || null
        }
      })

      return device
    }
  )

  app.get(
    "/",
    {
      preHandler: [app.authenticate]
    },
    async (request, reply) => {
      if (!request.authUser) {
        return reply.status(401).send({ message: "Unauthorized" })
      }

      return prisma.device.findMany({
        where: { userId: request.authUser.userId },
        orderBy: { lastActiveAt: "desc" }
      })
    }
  )

  app.delete(
    "/:id",
    {
      preHandler: [app.authenticate]
    },
    async (request, reply) => {
      if (!request.authUser) {
        return reply.status(401).send({ message: "Unauthorized" })
      }

      const { id } = request.params as { id: string }
      const device = await prisma.device.findUnique({ where: { id } })
      if (!device || device.userId !== request.authUser.userId) {
        return reply.status(404).send({ message: "Device not found" })
      }

      await prisma.device.delete({ where: { id } })
      return { ok: true }
    }
  )
}

export default deviceRoutes

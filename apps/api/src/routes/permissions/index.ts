import type { FastifyPluginAsync } from "fastify"
import { prisma } from "@snip/db"

const permissionRoutes: FastifyPluginAsync = async (app) => {
  app.get(
    "/operations",
    {
      preHandler: [app.authenticate]
    },
    async (request, reply) => {
      if (!request.authUser) {
        return reply.status(401).send({ message: "Unauthorized" })
      }

      const apis = await prisma.api.findMany({
        include: {
          operations: {
            orderBy: [
              {
                httpMethod: "asc"
              },
              {
                key: "asc"
              }
            ]
          }
        },
        orderBy: {
          name: "asc"
        }
      })

      return apis.map((api) => ({
        slug: api.slug,
        name: api.name,
        baseUrl: api.baseUrl,
        iconUrl: api.iconUrl,
        oauthScopes:
          api.oauthConfig &&
          typeof api.oauthConfig === "object" &&
          "scopes" in api.oauthConfig &&
          Array.isArray((api.oauthConfig as { scopes?: unknown }).scopes)
            ? ((api.oauthConfig as { scopes: unknown[] }).scopes.filter(
                (value): value is string => typeof value === "string"
              ) as string[])
            : [],
        operations: api.operations.map((operation) => ({
          ...operation,
          operationKey: operation.key,
          operationSlug: operation.key.includes(":") ? operation.key.split(":")[1] ?? operation.key : operation.key,
          method: operation.httpMethod ?? "ACTION",
          dangerLevel: operation.operationType
        }))
      }))
    }
  )
}

export default permissionRoutes

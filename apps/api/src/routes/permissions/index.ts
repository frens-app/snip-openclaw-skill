import type { FastifyPluginAsync } from "fastify"
import { prisma } from "@snip/db"

const permissionRoutes: FastifyPluginAsync = async (app) => {
  app.get(
    "/endpoints",
    {
      preHandler: [app.authenticate]
    },
    async (request, reply) => {
      if (!request.authUser) {
        return reply.status(401).send({ message: "Unauthorized" })
      }

      const apis = await prisma.api.findMany({
        include: {
          endpoints: {
            orderBy: [
              {
                httpMethod: "asc"
              },
              {
                slug: "asc"
              }
            ]
          }
        },
        orderBy: {
          name: "asc"
        }
      })

      return apis.map((api) => ({
        id: api.id,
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
        endpoints: api.endpoints.map((endpoint) => ({
          ...endpoint,
          method: endpoint.httpMethod ?? "ACTION",
          dangerLevel: endpoint.operationType
        }))
      }))
    }
  )
}

export default permissionRoutes

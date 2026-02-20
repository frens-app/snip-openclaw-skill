import Fastify from "fastify"
import { config } from "./config.js"
import corsPlugin from "./plugins/cors.js"
import errorHandlerPlugin from "./plugins/errorHandler.js"
import authPlugin from "./plugins/auth.js"
import authRoutes from "./routes/auth/index.js"
import userDeviceRoutes from "./routes/user-devices/index.js"
import connectionRoutes from "./routes/connections/index.js"
import tokenRoutes from "./routes/tokens/index.js"
import permissionRoutes from "./routes/permissions/index.js"
import approvalRoutes from "./routes/approvals/index.js"
import proxyRoutes from "./routes/proxy/index.js"
import proxyV2Routes from "./routes/proxy-v2/index.js"
import catalogV2Routes from "./routes/catalog-v2/index.js"
import activityRoutes from "./routes/activity/index.js"
import publicRoutes from "./routes/public/index.js"

export function buildServer() {
  const app = Fastify({
    logger: {
      level: process.env.LOG_LEVEL ?? (process.env.NODE_ENV === "production" ? "info" : "warn")
    }
  })

  app.register(corsPlugin)
  app.register(errorHandlerPlugin)
  app.register(authPlugin)

  app.get("/health", async () => ({ ok: true, service: "snip-api" }))

  app.register(authRoutes, { prefix: "/auth" })
  app.register(userDeviceRoutes, { prefix: "/user-devices" })
  app.register(connectionRoutes, { prefix: "/connections" })
  app.register(tokenRoutes, { prefix: "/tokens" })
  app.register(permissionRoutes, { prefix: "/permissions" })
  app.register(approvalRoutes, { prefix: "/approvals" })
  app.register(activityRoutes, { prefix: "/activity" })
  app.register(proxyRoutes, { prefix: "/v1/proxy-requests" })
  app.register(proxyV2Routes, { prefix: "/v2/proxy-requests" })
  app.register(catalogV2Routes, { prefix: "/v2/catalog" })
  app.register(publicRoutes, { prefix: "/public" })

  return app
}

async function start() {
  const app = buildServer()
  await app.listen({
    port: config.port,
    host: config.host
  })
}

start().catch((error) => {
  console.error(error)
  process.exit(1)
})

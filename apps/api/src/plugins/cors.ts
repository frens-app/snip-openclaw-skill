import fp from "fastify-plugin"
import cors from "@fastify/cors"
import { config } from "../config.js"

export default fp(async (app) => {
  await app.register(cors, {
    origin:
      process.env.NODE_ENV === "production" && config.corsAllowedOrigins.length
        ? config.corsAllowedOrigins
        : true,
    credentials: true
  })
})

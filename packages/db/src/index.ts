import { PrismaPg } from "@prisma/adapter-pg"
import { PrismaClient } from "@prisma/client"
import { Pool } from "pg"

const databaseUrl =
  process.env.DATABASE_URL ?? "postgresql://postgres:postgres@localhost:5432/snip"
const pool = new Pool({
  connectionString: databaseUrl
})
const adapter = new PrismaPg(pool)
const enableQueryLogging = process.env.PRISMA_QUERY_LOGS === "true"
const isDevelopment = process.env.NODE_ENV === "development"

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient
}

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    adapter,
    log: isDevelopment
      ? enableQueryLogging
        ? ["query", "error", "warn"]
        : ["error", "warn"]
      : ["error"]
  })

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma
}

export * from "@prisma/client"

import { PrismaClient } from "@prisma/client";
const globalForPrisma = globalThis;
const enableQueryLogging = process.env.PRISMA_QUERY_LOGS === "true";
const isDevelopment = process.env.NODE_ENV === "development";
export const prisma = globalForPrisma.prisma ??
    new PrismaClient({
        log: isDevelopment
            ? enableQueryLogging
                ? ["query", "error", "warn"]
                : ["error", "warn"]
            : ["error"]
    });
if (process.env.NODE_ENV !== "production") {
    globalForPrisma.prisma = prisma;
}
export * from "@prisma/client";
//# sourceMappingURL=index.js.map

import { PrismaPg } from "@prisma/adapter-pg"
import {
  PrismaClient,
  ApprovalMode,
  ApiOperationType,
  Prisma,
  ApiExecutionLocation,
  ApiAuthorityMode
} from "@prisma/client"
import { Pool } from "pg"
import { PROVIDER_REGISTRY } from "../../api-contracts/src/index.ts"

const databaseUrl = process.env.DATABASE_URL ?? "postgresql://postgres:postgres@localhost:5432/snip"
const pool = new Pool({
  connectionString: databaseUrl
})
const adapter = new PrismaPg(pool)
const prisma = new PrismaClient({ adapter })

type SeedApi = {
  slug: string
  name: string
  baseUrl: string
  iconUrl: string
  defaultAutoPollIntervalMs: number
  defaultExecutionLocation: ApiExecutionLocation
  defaultAuthorityMode: ApiAuthorityMode
  oauthConfig?: Record<string, unknown>
  operations: {
    key: string
    operationType: ApiOperationType
    description: string
    displayName?: string
    httpMethod?: string
    pathPattern?: string
    defaultApprovalMode: ApprovalMode
    validApprovalModes: ApprovalMode[]
    autoPollIntervalMs?: number
    executionLocation: ApiExecutionLocation
    authorityMode: ApiAuthorityMode
  }[]
}

const registry: SeedApi[] = PROVIDER_REGISTRY.map((provider) => ({
  slug: provider.slug,
  name: provider.name,
  baseUrl: provider.baseUrl,
  iconUrl: provider.iconUrl,
  defaultAutoPollIntervalMs: provider.defaultAutoPollIntervalMs,
  defaultExecutionLocation: provider.defaultExecutionLocation as ApiExecutionLocation,
  defaultAuthorityMode: provider.defaultAuthorityMode as ApiAuthorityMode,
  oauthConfig: provider.oauthConfig,
  operations: provider.endpoints.map((endpoint) => ({
    key: endpoint.key,
    operationType: endpoint.operationType as ApiOperationType,
    description: endpoint.description,
    displayName: endpoint.displayName,
    httpMethod: endpoint.httpMethod,
    pathPattern: endpoint.pathPattern,
    defaultApprovalMode: endpoint.defaultApprovalMode as ApprovalMode,
    validApprovalModes: endpoint.validApprovalModes as ApprovalMode[],
    autoPollIntervalMs: endpoint.autoPollIntervalMs,
    executionLocation: endpoint.executionLocation as ApiExecutionLocation,
    authorityMode: endpoint.authorityMode as ApiAuthorityMode
  }))
}))

async function main() {
  for (const apiEntry of registry) {
    await prisma.api.upsert({
      where: { slug: apiEntry.slug },
      update: {
        name: apiEntry.name,
        baseUrl: apiEntry.baseUrl,
        iconUrl: apiEntry.iconUrl,
        defaultAutoPollIntervalMs: apiEntry.defaultAutoPollIntervalMs,
        defaultExecutionLocation: apiEntry.defaultExecutionLocation,
        defaultAuthorityMode: apiEntry.defaultAuthorityMode,
        oauthConfig: (apiEntry.oauthConfig as Prisma.InputJsonValue | undefined) ?? Prisma.DbNull,
        disabledAt: null,
        disabledReasonCode: null,
        disabledReason: null
      },
      create: {
        slug: apiEntry.slug,
        name: apiEntry.name,
        baseUrl: apiEntry.baseUrl,
        iconUrl: apiEntry.iconUrl,
        defaultAutoPollIntervalMs: apiEntry.defaultAutoPollIntervalMs,
        defaultExecutionLocation: apiEntry.defaultExecutionLocation,
        defaultAuthorityMode: apiEntry.defaultAuthorityMode,
        oauthConfig: (apiEntry.oauthConfig as Prisma.InputJsonValue | undefined) ?? Prisma.DbNull
      }
    })

    for (const operation of apiEntry.operations) {
      await prisma.apiOperation.upsert({
        where: { key: operation.key },
        update: {
          apiSlug: apiEntry.slug,
          operationType: operation.operationType,
          description: operation.description,
          displayName: operation.displayName ?? null,
          httpMethod: operation.httpMethod ?? null,
          pathPattern: operation.pathPattern ?? null,
          defaultApprovalMode: operation.defaultApprovalMode,
          validApprovalModes: operation.validApprovalModes,
          autoPollIntervalMs: operation.autoPollIntervalMs ?? null,
          executionLocation: operation.executionLocation,
          authorityMode: operation.authorityMode,
          disabledAt: null,
          disabledReasonCode: null,
          disabledReason: null
        },
        create: {
          key: operation.key,
          apiSlug: apiEntry.slug,
          operationType: operation.operationType,
          description: operation.description,
          displayName: operation.displayName ?? null,
          httpMethod: operation.httpMethod ?? null,
          pathPattern: operation.pathPattern ?? null,
          defaultApprovalMode: operation.defaultApprovalMode,
          validApprovalModes: operation.validApprovalModes,
          autoPollIntervalMs: operation.autoPollIntervalMs ?? null,
          executionLocation: operation.executionLocation,
          authorityMode: operation.authorityMode
        }
      })
    }
  }
}

main()
  .then(async () => {
    await prisma.$disconnect()
    await pool.end()
  })
  .catch(async (error) => {
    console.error("Seed failed", error)
    await prisma.$disconnect()
    await pool.end()
    process.exit(1)
  })

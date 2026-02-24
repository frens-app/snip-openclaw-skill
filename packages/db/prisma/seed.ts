import { PrismaPg } from "@prisma/adapter-pg"
import {
  PrismaClient,
  ApprovalMode,
  ApiEndpointOperationType,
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
  endpoints: {
    slug: string
    httpMethod?: string
    pathPattern: string
    description: string
    operationType: ApiEndpointOperationType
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
  endpoints: provider.endpoints.map((endpoint) => ({
    slug: endpoint.slug,
    httpMethod: endpoint.httpMethod,
    pathPattern: endpoint.pathPattern,
    description: endpoint.description,
    operationType: endpoint.operationType as ApiEndpointOperationType,
    defaultApprovalMode: endpoint.defaultApprovalMode as ApprovalMode,
    validApprovalModes: endpoint.validApprovalModes as ApprovalMode[],
    autoPollIntervalMs: endpoint.autoPollIntervalMs,
    executionLocation: endpoint.executionLocation as ApiExecutionLocation,
    authorityMode: endpoint.authorityMode as ApiAuthorityMode
  }))
}))

async function main() {
  for (const apiEntry of registry) {
    const api = await prisma.api.upsert({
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

    for (const endpoint of apiEntry.endpoints) {
      await prisma.apiEndpoint.upsert({
        where: {
          apiId_slug: {
            apiId: api.id,
            slug: endpoint.slug
          }
        },
        update: {
          httpMethod: endpoint.httpMethod,
          pathPattern: endpoint.pathPattern,
          operationType: endpoint.operationType,
          description: endpoint.description,
          defaultApprovalMode: endpoint.defaultApprovalMode,
          validApprovalModes: endpoint.validApprovalModes,
          autoPollIntervalMs: endpoint.autoPollIntervalMs ?? null,
          executionLocation: endpoint.executionLocation,
          authorityMode: endpoint.authorityMode,
          disabledAt: null,
          disabledReasonCode: null,
          disabledReason: null
        },
        create: {
          apiId: api.id,
          slug: endpoint.slug,
          httpMethod: endpoint.httpMethod,
          pathPattern: endpoint.pathPattern,
          operationType: endpoint.operationType,
          description: endpoint.description,
          defaultApprovalMode: endpoint.defaultApprovalMode,
          validApprovalModes: endpoint.validApprovalModes,
          autoPollIntervalMs: endpoint.autoPollIntervalMs ?? null,
          executionLocation: endpoint.executionLocation,
          authorityMode: endpoint.authorityMode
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

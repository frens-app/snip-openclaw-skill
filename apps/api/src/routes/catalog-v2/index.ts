import fs from "node:fs/promises"
import { createRequire } from "node:module"
import path from "node:path"
import type { FastifyPluginAsync } from "fastify"
import { prisma } from "@snip/db"
import { ENDPOINT_CONTRACTS_BY_KEY } from "@snip/api-contracts"
import { extractBearerToken } from "../../services/proxy.service.js"

const require = createRequire(import.meta.url)
const schemaCache = new Map<string, Record<string, unknown> | null>()

type PermissionRecord = {
  id: string
  approvalMode: string
  expiresAt: Date | null
  endpoint: {
    slug: string
    httpMethod: string | null
    pathPattern: string
    description: string | null
    validApprovalModes: string[]
    disabledAt: Date | null
    api: {
      slug: string
      name: string
      iconUrl: string | null
      baseUrl: string
      disabledAt: Date | null
    }
  }
}

function schemaDirCandidates(): string[] {
  const candidates: string[] = []

  try {
    const contractsEntryPath = require.resolve("@snip/api-contracts")
    candidates.push(path.resolve(path.dirname(contractsEntryPath), "../generated/json-schema"))
  } catch {
    // Ignore package resolution failures and continue with cwd-based fallbacks.
  }

  candidates.push(path.resolve(process.cwd(), "packages/api-contracts/generated/json-schema"))
  candidates.push(path.resolve(process.cwd(), "../../packages/api-contracts/generated/json-schema"))

  return [...new Set(candidates)]
}

async function readSchemaById(schemaId: string): Promise<Record<string, unknown> | null> {
  if (schemaCache.has(schemaId)) {
    return schemaCache.get(schemaId) ?? null
  }

  for (const dir of schemaDirCandidates()) {
    const filePath = path.resolve(dir, `${schemaId}.json`)
    try {
      const raw = await fs.readFile(filePath, "utf8")
      const parsed = JSON.parse(raw) as Record<string, unknown>
      schemaCache.set(schemaId, parsed)
      return parsed
    } catch {
      // Try next candidate.
    }
  }

  schemaCache.set(schemaId, null)
  return null
}

function isPermissionActive(permission: PermissionRecord, now: Date): boolean {
  if (permission.endpoint.disabledAt || permission.endpoint.api.disabledAt) {
    return false
  }

  if (permission.expiresAt && permission.expiresAt <= now) {
    return false
  }

  return true
}

function endpointKey(permission: PermissionRecord): string {
  return `${permission.endpoint.api.slug}:${permission.endpoint.slug}`
}

async function fetchTokenPermissions(agentOpaqueToken: string): Promise<PermissionRecord[] | null> {
  const token = await prisma.agentToken.findUnique({
    where: { token: agentOpaqueToken },
    include: {
      permissions: {
        include: {
          endpoint: {
            include: {
              api: true
            }
          }
        }
      }
    }
  })

  if (!token || token.isRevoked || (token.expiresAt && token.expiresAt <= new Date())) {
    return null
  }

  const now = new Date()
  return token.permissions.filter((permission) => isPermissionActive(permission as PermissionRecord, now)) as PermissionRecord[]
}

const catalogV2Routes: FastifyPluginAsync = async (app) => {
  app.get("/providers/:providerSlug/endpoints", async (request, reply) => {
    const agentToken = extractBearerToken(request.headers.authorization)
    if (!agentToken) {
      return reply.status(401).send({ message: "Missing or invalid bearer token" })
    }

    const permissions = await fetchTokenPermissions(agentToken)
    if (!permissions) {
      return reply.status(404).send({ message: "Agent token not found or expired" })
    }

    const { providerSlug } = request.params as { providerSlug: string }
    const providerPermissions = permissions.filter((permission) => permission.endpoint.api.slug === providerSlug)

    if (!providerPermissions.length) {
      return reply.send({
        provider: null,
        endpoints: []
      })
    }

    const provider = providerPermissions[0]?.endpoint.api
    const endpoints = (
      await Promise.all(
      providerPermissions.map(async (permission) => {
        const key = endpointKey(permission)
        const contract = ENDPOINT_CONTRACTS_BY_KEY.get(key)
        // Embed schemas in provider list response to avoid a second round-trip
        // for the common "discover then execute" path in LLM tool calls.
        const [pathParamsSchema, querySchema, requestBodySchema, responseSchema] = await Promise.all([
          contract?.pathParamsSchemaId ? readSchemaById(contract.pathParamsSchemaId) : Promise.resolve(null),
          contract?.querySchemaId ? readSchemaById(contract.querySchemaId) : Promise.resolve(null),
          contract?.requestBodySchemaId ? readSchemaById(contract.requestBodySchemaId) : Promise.resolve(null),
          contract?.responseSchemaId ? readSchemaById(contract.responseSchemaId) : Promise.resolve(null)
        ])

        return {
          endpointKey: key,
          endpointSlug: permission.endpoint.slug,
          method: permission.endpoint.httpMethod ?? "ACTION",
          httpMethod: permission.endpoint.httpMethod,
          pathPattern: permission.endpoint.pathPattern,
          description: permission.endpoint.description,
          approvalMode: permission.approvalMode,
          validApprovalModes: permission.endpoint.validApprovalModes,
          requestBodySchemaId: contract?.requestBodySchemaId ?? null,
          querySchemaId: contract?.querySchemaId ?? null,
          pathParamsSchemaId: contract?.pathParamsSchemaId ?? null,
          responseSchemaId: contract?.responseSchemaId ?? null,
          schemas: {
            pathParams: pathParamsSchema,
            query: querySchema,
            requestBody: requestBodySchema,
            response: responseSchema
          }
        }
      })
      )
    ).sort((a, b) => `${a.method}:${a.endpointSlug}`.localeCompare(`${b.method}:${b.endpointSlug}`))

    return reply.send({
      provider: {
        slug: provider?.slug,
        name: provider?.name,
        baseUrl: provider?.baseUrl,
        iconUrl: provider?.iconUrl
      },
      endpoints
    })
  })

  app.get("/endpoints/:endpointKey", async (request, reply) => {
    const agentToken = extractBearerToken(request.headers.authorization)
    if (!agentToken) {
      return reply.status(401).send({ message: "Missing or invalid bearer token" })
    }

    const permissions = await fetchTokenPermissions(agentToken)
    if (!permissions) {
      return reply.status(404).send({ message: "Agent token not found or expired" })
    }

    const { endpointKey: keyFromPath } = request.params as { endpointKey: string }
    const key = decodeURIComponent(keyFromPath)
    const permission = permissions.find((item) => endpointKey(item) === key)

    if (!permission) {
      return reply.status(404).send({ message: "Endpoint is not available for this token" })
    }

    const contract = ENDPOINT_CONTRACTS_BY_KEY.get(key)
    if (!contract) {
      return reply.status(404).send({ message: "Endpoint contract not found" })
    }

    // Keep a single-endpoint detail route as a fallback for targeted refreshes
    // when provider-level catalog data is insufficient.
    const [pathParamsSchema, querySchema, requestBodySchema, responseSchema] = await Promise.all([
      contract.pathParamsSchemaId ? readSchemaById(contract.pathParamsSchemaId) : Promise.resolve(null),
      contract.querySchemaId ? readSchemaById(contract.querySchemaId) : Promise.resolve(null),
      contract.requestBodySchemaId ? readSchemaById(contract.requestBodySchemaId) : Promise.resolve(null),
      readSchemaById(contract.responseSchemaId)
    ])

    return reply.send({
      endpoint: {
        endpointKey: key,
        providerSlug: permission.endpoint.api.slug,
        providerName: permission.endpoint.api.name,
        endpointSlug: permission.endpoint.slug,
        method: permission.endpoint.httpMethod ?? "ACTION",
        httpMethod: permission.endpoint.httpMethod,
        pathPattern: permission.endpoint.pathPattern,
        description: permission.endpoint.description,
        approvalMode: permission.approvalMode,
        validApprovalModes: permission.endpoint.validApprovalModes,
        requestBodySchemaId: contract.requestBodySchemaId,
        querySchemaId: contract.querySchemaId,
        pathParamsSchemaId: contract.pathParamsSchemaId,
        responseSchemaId: contract.responseSchemaId
      },
      schemas: {
        pathParams: pathParamsSchema,
        query: querySchema,
        requestBody: requestBodySchema,
        response: responseSchema
      }
    })
  })
}

export default catalogV2Routes

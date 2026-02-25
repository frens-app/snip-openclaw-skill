import { createHash } from "node:crypto"
import fs from "node:fs/promises"
import { createRequire } from "node:module"
import path from "node:path"
import { z } from "zod"
import { prisma } from "@snip/db"
import { ENDPOINT_CONTRACTS_BY_KEY, type EndpointContract } from "@snip/api-contracts"
import { createOperationRequest, getOperationRequestResult } from "./proxy.service.js"
import {
  findAgentClientCredentialByBearerToken,
  findAgentClientCredentialByBearerTokenWithPermissions
} from "./agent-client-auth.service.js"

const require = createRequire(import.meta.url)

const OPERATIONS_CACHE_TTL_SECONDS = 300
const schemaCache = new Map<string, Record<string, unknown> | null>()
const knownArgsEnvelopeKeys = new Set(["path", "query", "body"])

type PermissionRecord = {
  approvalMode: string
  expiresAt: Date | null
  operation: {
    key: string
    httpMethod: string | null
    pathPattern: string | null
    description: string | null
    displayName: string | null
    validApprovalModes: string[]
    disabledAt: Date | null
    executionLocation: "SERVER_PROVIDER" | "IOS_DEVICE" | null
    api: {
      slug: string
      name: string
      iconUrl: string | null
      disabledAt: Date | null
      baseUrl: string
      defaultExecutionLocation: "SERVER_PROVIDER" | "IOS_DEVICE"
    }
  }
}

type AgentClientWithPermissions = {
  id: string
  credentialExpiresAt: Date | null
  permissions: PermissionRecord[]
}

export type OperationSummary = {
  operationKey: string
  operationSlug: string
  providerSlug: string
  providerName: string
  providerIconUrl: string | null
  providerBaseUrl: string
  displayName: string | null
  method: string | null
  pathPattern: string | null
  submitPath: string
  description: string | null
  approvalMode: string
  validApprovalModes: string[]
  argsSchemaId: string
  responseSchemaId: string
}

export type OperationsCatalog = {
  cacheTtlSeconds: number
  schemaSetHash: string
  operations: OperationSummary[]
}

type StructuredError = {
  statusCode: number
  payload: {
    code: string
    message: string
    errorClass: string
    recoverable: boolean
    nextAction: "refresh_operations" | "fetch_operation_detail" | "ask_user_for_missing_fields" | "stop"
    currentSchemaSetHash?: string
    missingFields?: string[]
    details?: unknown
  }
}

const OperationRequestSchema = z
  .object({
    operationKey: z.string().min(1),
    input: z.record(z.unknown()),
    threadId: z.string().min(1).optional(),
    threadType: z.string().min(1).optional(),
    clientSchemaSetHash: z.string().min(1).optional()
  })
  .strict()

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

function operationSlugFromKey(operationKey: string): string {
  const [, operationSlug] = operationKey.split(":")
  return operationSlug ?? operationKey
}

function submitPathForOperationKey(key: string): string {
  const [providerSlug, operationSlug] = key.split(":")
  if (!providerSlug || !operationSlug) {
    throw new Error(`Invalid operation key: ${key}`)
  }

  return `/v3/operation-requests/${providerSlug}/${operationSlug}`
}

function isPermissionActive(permission: PermissionRecord, now: Date): boolean {
  if (permission.operation.disabledAt || permission.operation.api.disabledAt) {
    return false
  }

  if (permission.expiresAt && permission.expiresAt <= now) {
    return false
  }

  return true
}

function toOperationSummary(permission: PermissionRecord, contract: EndpointContract): OperationSummary {
  return {
    operationKey: permission.operation.key,
    operationSlug: operationSlugFromKey(permission.operation.key),
    providerSlug: permission.operation.api.slug,
    providerName: permission.operation.api.name,
    providerIconUrl: permission.operation.api.iconUrl,
    providerBaseUrl: permission.operation.api.baseUrl,
    displayName: permission.operation.displayName,
    method: permission.operation.httpMethod,
    pathPattern: permission.operation.pathPattern,
    submitPath: submitPathForOperationKey(permission.operation.key),
    description: permission.operation.description,
    approvalMode: permission.approvalMode,
    validApprovalModes: permission.operation.validApprovalModes,
    argsSchemaId: contract.operationArgsSchemaId,
    responseSchemaId: contract.responseSchemaId
  }
}

function computeSchemaSetHash(operations: OperationSummary[]): string {
  const digest = createHash("sha256")
  const normalized = [...operations]
    .sort((a, b) => a.operationKey.localeCompare(b.operationKey))
    .map((operation) => `${operation.operationKey}|${operation.argsSchemaId}|${operation.responseSchemaId}`)
    .join("\n")
  digest.update(normalized)
  return digest.digest("hex")
}

async function fetchAgentClientWithPermissions(agentOpaqueToken: string): Promise<AgentClientWithPermissions | null> {
  const credential = await findAgentClientCredentialByBearerTokenWithPermissions(agentOpaqueToken)

  if (
    !credential ||
    credential.authMethod !== "BEARER_TOKEN" ||
    credential.isRevoked ||
    (credential.expiresAt && credential.expiresAt <= new Date()) ||
    credential.agentClient.isRevoked ||
    credential.agentClient.user.accessFrozenAt
  ) {
    return null
  }

  const now = new Date()
  const activePermissions = credential.agentClient.permissions.filter((permission) =>
    isPermissionActive(permission as PermissionRecord, now)
  )
  return {
    id: credential.agentClientId,
    credentialExpiresAt: credential.expiresAt,
    permissions: activePermissions as PermissionRecord[]
  }
}

function buildCatalog(agentClient: AgentClientWithPermissions): OperationsCatalog {
  const operations: OperationSummary[] = []
  for (const permission of agentClient.permissions) {
    const contract = ENDPOINT_CONTRACTS_BY_KEY.get(permission.operation.key)
    if (!contract) {
      continue
    }
    operations.push(toOperationSummary(permission, contract))
  }

  return {
    cacheTtlSeconds: OPERATIONS_CACHE_TTL_SECONDS,
    schemaSetHash: computeSchemaSetHash(operations),
    operations: operations.sort((a, b) => a.operationKey.localeCompare(b.operationKey))
  }
}

function fillPathPattern(pathPattern: string, pathParams: Record<string, unknown>): string {
  return pathPattern.replace(/\{([^}]+)\}/g, (_match, key: string) => {
    const value = pathParams[key]
    return encodeURIComponent(value === undefined || value === null ? "" : String(value))
  })
}

function canonicalizeArgs(rawArgs: Record<string, unknown>): Record<string, unknown> {
  const flat: Record<string, unknown> = {}

  for (const [key, value] of Object.entries(rawArgs)) {
    if (!knownArgsEnvelopeKeys.has(key)) {
      flat[key] = value
    }
  }

  const groupedPath = rawArgs.path
  if (groupedPath && typeof groupedPath === "object" && !Array.isArray(groupedPath)) {
    for (const [key, value] of Object.entries(groupedPath)) {
      if (!(key in flat)) {
        flat[key] = value
      }
    }
  }

  const groupedQuery = rawArgs.query
  if (groupedQuery && typeof groupedQuery === "object" && !Array.isArray(groupedQuery)) {
    for (const [key, value] of Object.entries(groupedQuery)) {
      if (!(key in flat)) {
        flat[key] = value
      }
    }
  }

  const groupedBody = rawArgs.body
  if (groupedBody && typeof groupedBody === "object" && !Array.isArray(groupedBody)) {
    for (const [key, value] of Object.entries(groupedBody)) {
      if (!(key in flat)) {
        flat[key] = value
      }
    }
  }

  return flat
}

function toValidationDetails(error: z.ZodError): Array<{ path: string; message: string; code: string }> {
  return error.issues.map((issue) => ({
    path: issue.path.length ? issue.path.join(".") : "$",
    message: issue.message,
    code: issue.code
  }))
}

function missingFieldNames(error: z.ZodError): string[] {
  const fields = new Set<string>()
  for (const issue of error.issues) {
    if (issue.code === "invalid_type" && issue.received === "undefined" && issue.path.length > 0) {
      fields.add(String(issue.path[0]))
    }
  }
  return [...fields].sort()
}

function mapArgsToTransport(contract: EndpointContract, args: Record<string, unknown>): {
  pathParams: Record<string, unknown>
  query: Record<string, string | number | boolean>
  body: Record<string, unknown>
} {
  const pathParams: Record<string, unknown> = {}
  const query: Record<string, string | number | boolean> = {}
  const body: Record<string, unknown> = {}

  for (const [argName, value] of Object.entries(args)) {
    const binding = contract.argBindings[argName]
    if (!binding) {
      continue
    }

    if (binding.in === "path") {
      pathParams[binding.targetKey] = value
      continue
    }

    if (binding.in === "query") {
      if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
        query[binding.targetKey] = value
      }
      continue
    }

    body[binding.targetKey] = value
  }

  return { pathParams, query, body }
}

function capabilityError(
  message: string,
  schemaSetHash: string,
  statusCode = 404,
  nextAction: StructuredError["payload"]["nextAction"] = "refresh_operations"
): StructuredError {
  return {
    statusCode,
    payload: {
      code: "capability_mismatch",
      message,
      errorClass: "capability_mismatch",
      recoverable: true,
      nextAction,
      currentSchemaSetHash: schemaSetHash
    }
  }
}

export async function listOperationsForToken(agentOpaqueToken: string): Promise<OperationsCatalog | null> {
  const agentClient = await fetchAgentClientWithPermissions(agentOpaqueToken)
  if (!agentClient) {
    return null
  }

  return buildCatalog(agentClient)
}

export async function getOperationDetailForToken(
  agentOpaqueToken: string,
  key: string
): Promise<
  | {
      statusCode: 200
      payload: {
        cacheTtlSeconds: number
        schemaSetHash: string
        operation: OperationSummary
        argsSchema: Record<string, unknown> | null
        responseSchema: Record<string, unknown> | null
        transportHints: {
          method: string | null
          pathPattern: string | null
        }
      }
    }
  | StructuredError
> {
  const agentClient = await fetchAgentClientWithPermissions(agentOpaqueToken)
  if (!agentClient) {
    return {
      statusCode: 404,
      payload: {
        code: "auth_error",
        message: "Agent credential not found or expired",
        errorClass: "auth_error",
        recoverable: false,
        nextAction: "stop"
      }
    }
  }

  const catalog = buildCatalog(agentClient)
  const operation = catalog.operations.find((item) => item.operationKey === key)
  if (!operation) {
    return capabilityError("Operation is not available for this credential", catalog.schemaSetHash)
  }

  const contract = ENDPOINT_CONTRACTS_BY_KEY.get(operation.operationKey)
  if (!contract) {
    return {
      statusCode: 404,
      payload: {
        code: "operation_not_found",
        message: "Operation contract not found",
        errorClass: "operation_not_found",
        recoverable: false,
        nextAction: "stop",
        currentSchemaSetHash: catalog.schemaSetHash
      }
    }
  }

  const [argsSchema, responseSchema] = await Promise.all([
    readSchemaById(contract.operationArgsSchemaId),
    readSchemaById(contract.responseSchemaId)
  ])

  return {
    statusCode: 200,
    payload: {
      cacheTtlSeconds: catalog.cacheTtlSeconds,
      schemaSetHash: catalog.schemaSetHash,
      operation,
      argsSchema,
      responseSchema,
      transportHints: {
        method: operation.method,
        pathPattern: operation.pathPattern
      }
    }
  }
}

export async function submitOperationRequest(
  agentOpaqueToken: string,
  input: unknown
): Promise<
  | {
      statusCode: number
      payload: Record<string, unknown>
    }
  | StructuredError
> {
  const parsedEnvelope = OperationRequestSchema.safeParse(input)
  if (!parsedEnvelope.success) {
    const details = toValidationDetails(parsedEnvelope.error)
    const missingFields = missingFieldNames(parsedEnvelope.error)
    return {
      statusCode: 400,
      payload: {
        code: "validation_error",
        message: "Invalid operation request envelope",
        errorClass: "request_shape_mismatch",
        recoverable: missingFields.length === 0,
        nextAction: missingFields.length > 0 ? "ask_user_for_missing_fields" : "fetch_operation_detail",
        ...(missingFields.length > 0 ? { missingFields } : {}),
        details
      }
    }
  }

  const agentClient = await fetchAgentClientWithPermissions(agentOpaqueToken)
  if (!agentClient) {
    return {
      statusCode: 404,
      payload: {
        code: "auth_error",
        message: "Agent credential not found or expired",
        errorClass: "auth_error",
        recoverable: false,
        nextAction: "stop"
      }
    }
  }

  const envelope = parsedEnvelope.data
  const catalog = buildCatalog(agentClient)
  if (envelope.clientSchemaSetHash && envelope.clientSchemaSetHash !== catalog.schemaSetHash) {
    return {
      statusCode: 409,
      payload: {
        code: "schema_set_mismatch",
        message: "Client schema set is stale. Refresh operations and retry.",
        errorClass: "schema_set_mismatch",
        recoverable: true,
        nextAction: "refresh_operations",
        currentSchemaSetHash: catalog.schemaSetHash
      }
    }
  }

  const operation = catalog.operations.find((item) => item.operationKey === envelope.operationKey)
  if (!operation) {
    return capabilityError("Operation is not available for this credential", catalog.schemaSetHash)
  }

  const contract = ENDPOINT_CONTRACTS_BY_KEY.get(operation.operationKey)
  if (!contract) {
    return {
      statusCode: 404,
      payload: {
        code: "operation_not_found",
        message: "Operation contract not found",
        errorClass: "operation_not_found",
        recoverable: false,
        nextAction: "stop",
        currentSchemaSetHash: catalog.schemaSetHash
      }
    }
  }

  const rawArgs = envelope.input
  if (typeof rawArgs !== "object" || rawArgs === null || Array.isArray(rawArgs)) {
    return {
      statusCode: 400,
      payload: {
        code: "validation_error",
        message: "input must be an object",
        errorClass: "input_shape_mismatch",
        recoverable: true,
        nextAction: "fetch_operation_detail",
        currentSchemaSetHash: catalog.schemaSetHash
      }
    }
  }

  const canonicalArgs = canonicalizeArgs(rawArgs as Record<string, unknown>)
  const parsedArgs = contract.operationArgsSchema.safeParse(canonicalArgs)
  if (!parsedArgs.success) {
    const details = toValidationDetails(parsedArgs.error)
    const missingFields = missingFieldNames(parsedArgs.error)
    return {
      statusCode: 400,
      payload: {
        code: "validation_error",
        message: "Operation args failed schema validation",
        errorClass: missingFields.length > 0 ? "missing_required_args" : "invalid_arg_type",
        recoverable: true,
        nextAction: missingFields.length > 0 ? "ask_user_for_missing_fields" : "fetch_operation_detail",
        currentSchemaSetHash: catalog.schemaSetHash,
        ...(missingFields.length > 0 ? { missingFields } : {}),
        details
      }
    }
  }

  const isLocalIOSOperation = contract.executionLocation === "IOS_DEVICE"
  const transport = mapArgsToTransport(contract, parsedArgs.data as Record<string, unknown>)
  const requestUrl =
    !isLocalIOSOperation && contract.pathPattern
      ? fillPathPattern(contract.pathPattern, transport.pathParams)
      : null

  const created = await createOperationRequest(agentOpaqueToken, {
    operationKey: envelope.operationKey,
    method: isLocalIOSOperation ? null : contract.httpMethod,
    requestUrl,
    ...(isLocalIOSOperation
      ? { requestBody: parsedArgs.data as Record<string, unknown> }
      : Object.keys(transport.body).length > 0
        ? { requestBody: transport.body }
        : {}),
    ...(Object.keys(transport.query).length > 0 ? { query: transport.query } : {}),
    ...(envelope.threadId ? { threadId: envelope.threadId } : {}),
    ...(envelope.threadType ? { threadType: envelope.threadType } : {})
  })

  if (!created.response) {
    const errorStatus = created.errorStatus ?? 500
    const nextAction: StructuredError["payload"]["nextAction"] =
      errorStatus === 403 || errorStatus === 404 ? "refresh_operations" : "stop"
    return {
      statusCode: errorStatus,
      payload: {
        code: errorStatus === 401 ? "auth_error" : "operation_submit_failed",
        message: created.errorMessage ?? "Failed to submit operation request",
        errorClass: errorStatus === 401 ? "auth_error" : "execution_error",
        recoverable: nextAction !== "stop",
        nextAction,
        currentSchemaSetHash: catalog.schemaSetHash
      }
    }
  }

  return {
    statusCode: 200,
    payload: created.response as unknown as Record<string, unknown>
  }
}

export async function pollOperationRequest(agentOpaqueToken: string, requestId: string) {
  return getOperationRequestResult(agentOpaqueToken, requestId)
}

export async function getOperationRequestTracking(agentOpaqueToken: string, requestId: string) {
  const credential = await findAgentClientCredentialByBearerToken(agentOpaqueToken)

  if (
    !credential ||
    credential.authMethod !== "BEARER_TOKEN" ||
    credential.isRevoked ||
    (credential.expiresAt && credential.expiresAt <= new Date()) ||
    credential.agentClient.isRevoked ||
    credential.agentClient.user.accessFrozenAt
  ) {
    return {
      tracking: null,
      unauthorized: true
    }
  }

  const request = await prisma.operationRequest.findUnique({
    where: { id: requestId },
    select: {
      id: true,
      agentClientId: true,
      result: true,
      resultReason: true,
      createdAt: true,
      updatedAt: true,
      durationMs: true,
      pendingPollIntervalMs: true,
      requestUrl: true,
      httpMethod: true,
      operationKey: true,
      threadId: true,
      threadType: true,
      autoExecutionTargetUserDeviceId: true,
      approvedBySessionId: true,
      executedBySessionId: true,
      approvalRequest: {
        select: {
          status: true,
          createdAt: true,
          respondedAt: true,
          expiresAt: true
        }
      }
    }
  })

  if (!request || request.agentClientId !== credential.agentClientId) {
    return {
      tracking: null,
      unauthorized: false
    }
  }

  return {
    tracking: {
      requestId: request.id,
      status: request.result,
      completionState:
        request.result === "PENDING_USER_APPROVAL" || request.result === "PENDING_EXECUTION"
          ? "NOT_COMPLETED"
          : request.result === "SUCCESS"
            ? "SUCCEEDED"
            : "FAILED",
      resultReason: request.resultReason,
      createdAt: request.createdAt.toISOString(),
      updatedAt: request.updatedAt.toISOString(),
      durationMs: request.durationMs,
      pollAgainAfterMs:
        request.result === "PENDING_USER_APPROVAL" || request.result === "PENDING_EXECUTION"
          ? request.pendingPollIntervalMs
          : 0,
      method: request.httpMethod ?? "ACTION",
      requestUrl: request.requestUrl,
      operationKey: request.operationKey,
      threadId: request.threadId,
      threadType: request.threadType,
      autoExecutionTargetUserDeviceId: request.autoExecutionTargetUserDeviceId,
      approval: {
        required: Boolean(request.approvalRequest),
        status: request.approvalRequest?.status ?? null,
        requestedAt: request.approvalRequest?.createdAt.toISOString() ?? null,
        respondedAt: request.approvalRequest?.respondedAt?.toISOString() ?? null,
        expiresAt: request.approvalRequest?.expiresAt.toISOString() ?? null,
        approvedBySessionId: request.approvedBySessionId
      },
      executedBySessionId: request.executedBySessionId
    },
    unauthorized: false
  }
}

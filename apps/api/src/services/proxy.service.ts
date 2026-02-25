import { prisma, Prisma, type ProxiedRequestResult } from "@snip/db"
import type {
  AgentPermissionsResponse,
  ApprovalMode,
  ProxyRequest,
  ProxyResultEnvelope,
  ProxyResultPollResponse,
  ProxyResponse,
  ProxyResult,
  ProxySubmitResponse
} from "@snip/shared"
import { ENDPOINT_CONTRACTS_BY_KEY } from "@snip/api-contracts"
import { createApprovalRequest, waitForApproval } from "./approval.service.js"
import { matchesPath } from "../lib/endpointMatcher.js"
import { encryptionService } from "./encryption.service.js"
import { googleAuthManager } from "./google-auth.service.js"
import {
  resolveServiceName,
  sendAutoProxyExecutionNotification,
  sendAutoProxyInfoNotification
} from "./proxy-notification.service.js"

const DEFAULT_POLL_TIMEOUT_MS = 90_000
const DEFAULT_AUTO_POLL_INTERVAL_MS = 1000
const DEFAULT_MANUAL_OR_DEVICE_POLL_INTERVAL_MS = 2000
const AUTO_EXECUTION_FALLBACK_AFTER_MS = 15_000
const IOS_AUTO_NO_ELIGIBLE_DEVICE_REASON =
  "No eligible iOS device with permission and push token is available for automatic execution"

function logProxyDebug(message: string, metadata: Record<string, unknown>) {
  console.warn("[proxy-debug]", message, metadata)
}

function googleConnectionFailureMessage(
  failureReason?: "CONNECTION_NOT_ACTIVE" | "MISSING_REFRESH_TOKEN" | "INVALID_GRANT" | "REFRESH_FAILED"
): string {
  switch (failureReason) {
    case "MISSING_REFRESH_TOKEN":
      return "Google OAuth connection is missing a refresh token. Reconnect the account and grant offline access."
    case "INVALID_GRANT":
      return "Google OAuth refresh token is invalid or revoked. Reconnect the account."
    case "CONNECTION_NOT_ACTIVE":
      return "Google OAuth connection is not active. Reconnect the account."
    case "REFRESH_FAILED":
      return "Google OAuth token refresh failed. Retry shortly or reconnect the account."
    default:
      return "Google OAuth connection is no longer valid. Reconnect the account."
  }
}

function normalizeEndpoint(endpoint: string): string {
  try {
    const parsed = new URL(endpoint, "https://snip.local")
    const path = parsed.pathname
    if (!path.startsWith("/")) {
      return `/${path}`
    }
    return path
  } catch {
    const path = endpoint.split("?")[0]?.split("#")[0] ?? endpoint
    if (!path.startsWith("/")) {
      return `/${path}`
    }
    return path
  }
}

function buildRequestUrlPath(
  endpointPath: string,
  query?: Record<string, string | number | boolean>
): string {
  const url = new URL(endpointPath, "https://snip.local")
  for (const [key, value] of Object.entries(query ?? {})) {
    url.searchParams.set(key, String(value))
  }
  return `${url.pathname}${url.search}`
}

function parseRequestUrlPath(
  requestUrl: string
): {
  endpointPath: string
  query: Record<string, string>
} {
  const parsed = new URL(requestUrl, "https://snip.local")
  const query: Record<string, string> = {}
  for (const [key, value] of parsed.searchParams.entries()) {
    query[key] = value
  }
  return {
    endpointPath: parsed.pathname,
    query
  }
}

function parseResponseBody(contentType: string | null, rawText: string): Record<string, unknown> | null {
  if (!rawText) {
    return null
  }

  if (contentType?.includes("application/json")) {
    try {
      return JSON.parse(rawText) as Record<string, unknown>
    } catch {
      return { raw: rawText }
    }
  }

  return { raw: rawText }
}

function resultReason(result: ProxiedRequestResult | ProxyResult, upstreamStatus?: number): string {
  switch (result) {
    case "SUCCESS":
      return "Request completed successfully"
    case "NO_PERMISSION":
      return "The agent token does not have permission for this endpoint"
    case "BLOCKED":
      return "This endpoint is blocked for the current agent token"
    case "RATE_LIMITED":
      return "This token exceeded its maximum request volume"
    case "EXPIRED":
      return "The token or permission is expired"
    case "USER_DECLINED":
      return "The user denied the approval request"
    case "TIMEOUT":
      return "User did not respond to approval request within 90 seconds"
    case "UPSTREAM_ERROR":
      return upstreamStatus
        ? `Upstream API returned HTTP ${upstreamStatus}`
        : "The upstream API request failed"
    case "PENDING_USER_APPROVAL":
      return "Pending user approval"
    case "PENDING_EXECUTION":
      return "Pending execution"
  }

  return "Unknown result"
}

function isPendingResult(status: ProxiedRequestResult | ProxyResult): boolean {
  return status === "PENDING_USER_APPROVAL" || status === "PENDING_EXECUTION"
}

async function waitForDeviceExecution(
  proxiedRequestId: string,
  timeoutMs = 90_000
): Promise<{
  requestUrl: string
  responseBody: Record<string, unknown> | null
  result: ProxyResult
  resultReason: string
} | null> {
  const start = Date.now()

  while (Date.now() - start < timeoutMs) {
    const item = await prisma.proxiedRequest.findUnique({
      where: { id: proxiedRequestId },
      select: {
        requestUrl: true,
        responseBody: true,
        result: true,
        resultReason: true
      }
    })

    if (!item) {
      return null
    }

    if (!isPendingResult(item.result)) {
      return {
        requestUrl: item.requestUrl,
        responseBody: (item.responseBody as Record<string, unknown> | null) ?? null,
        result: item.result as ProxyResult,
        resultReason: item.resultReason ?? resultReason(item.result as ProxyResult)
      }
    }

    await new Promise((resolve) => setTimeout(resolve, 500))
  }

  return null
}

function buildActionSummary(httpMethod: string | null, endpointPath: string, body?: Record<string, unknown>): string {
  const methodLabel = httpMethod ? httpMethod.toUpperCase() : "ACTION"
  const base = `${methodLabel} ${endpointPath}`
  if (!body) {
    return base
  }

  const preview = JSON.stringify(body)
  if (preview.length <= 120) {
    return `${base} with body ${preview}`
  }

  return `${base} with request body`
}

function hasAnyScope(grantedScopes: string[], acceptedScopes: string[]): boolean {
  return grantedScopes.some((scope) => acceptedScopes.includes(scope))
}

function hasRequiredConnectionScope(input: {
  apiSlug: string
  endpointSlug: string
  grantedScopes: string[]
}): boolean {
  const { apiSlug, endpointSlug, grantedScopes } = input

  if (apiSlug !== "google-calendar") {
    return true
  }

  if (endpointSlug === "events.insert" || endpointSlug === "events.update" || endpointSlug === "events.delete") {
    return hasAnyScope(grantedScopes, [
      "https://www.googleapis.com/auth/calendar",
      "https://www.googleapis.com/auth/calendar.events"
    ])
  }

  if (endpointSlug === "events.list" || endpointSlug === "events.get") {
    return hasAnyScope(grantedScopes, [
      "https://www.googleapis.com/auth/calendar",
      "https://www.googleapis.com/auth/calendar.events",
      "https://www.googleapis.com/auth/calendar.readonly"
    ])
  }

  return true
}

function toProxyResponse(input: {
  requestUrl: string
  requestBody?: Record<string, unknown> | undefined
  responseBody: Record<string, unknown> | null
  result: ProxyResult
  resultReason: string
  userContext?: string | undefined
}): ProxyResponse {
  return {
    requestUrl: input.requestUrl,
    ...(input.requestBody !== undefined ? { requestBody: input.requestBody } : {}),
    responseBody: input.responseBody,
    result: input.result,
    resultReason: input.resultReason,
    ...(input.userContext !== undefined ? { userContext: input.userContext } : {})
  }
}

function toProxySubmitResponse(input: {
  requestId: string
  status: ProxyResult
  recommendedPollIntervalMs: number
}): ProxySubmitResponse {
  const completionState = isPendingResult(input.status)
    ? "NOT_COMPLETED"
    : input.status === "SUCCESS"
      ? "SUCCEEDED"
      : "FAILED"

  return {
    requestId: input.requestId,
    status: input.status,
    completionState,
    pollTimeoutMs: DEFAULT_POLL_TIMEOUT_MS,
    recommendedPollIntervalMs: isPendingResult(input.status) ? input.recommendedPollIntervalMs : 0
  }
}

function toProxyResultEnvelope(input: {
  requestUrl: string
  requestBody?: Record<string, unknown> | null
  responseBody: Record<string, unknown> | null
  resultReason: string
  userContext?: string | null
}): ProxyResultEnvelope {
  return {
    requestUrl: input.requestUrl,
    ...(input.requestBody !== undefined && input.requestBody !== null
      ? { requestBody: input.requestBody }
      : {}),
    responseBody: input.responseBody,
    resultReason: input.resultReason,
    ...(input.userContext ? { userContext: input.userContext } : {})
  }
}

function toProxyPollResponse(input: {
  status: ProxyResult
  pollAgainAfterMs?: number
  result?: ProxyResultEnvelope
}): ProxyResultPollResponse {
  const completionState = isPendingResult(input.status)
    ? "NOT_COMPLETED"
    : input.status === "SUCCESS"
      ? "SUCCEEDED"
      : "FAILED"

  if (isPendingResult(input.status)) {
    return {
      status: input.status,
      completionState,
      pollAgainAfterMs: input.pollAgainAfterMs ?? DEFAULT_AUTO_POLL_INTERVAL_MS
    }
  }

  return {
    status: input.status,
    completionState,
    pollAgainAfterMs: 0,
    ...(input.result ? { result: input.result } : {})
  }
}

function resolvePendingPollIntervalMs(input: {
  approvalMode: ApprovalMode
  executionLocation: "SERVER_PROVIDER" | "IOS_DEVICE"
  endpointPollIntervalMs: number | null
  providerPollIntervalMs: number | null
}): number {
  if (input.approvalMode === "MANUAL" || input.executionLocation === "IOS_DEVICE") {
    return DEFAULT_MANUAL_OR_DEVICE_POLL_INTERVAL_MS
  }

  return input.endpointPollIntervalMs ?? input.providerPollIntervalMs ?? DEFAULT_AUTO_POLL_INTERVAL_MS
}

function schedulePendingRequestTimeout(proxiedRequestId: string) {
  logProxyDebug("pending timeout scheduled", {
    requestId: proxiedRequestId,
    timeoutMs: DEFAULT_POLL_TIMEOUT_MS
  })

  const timeout = setTimeout(async () => {
    const existing = await prisma.proxiedRequest.findUnique({
      where: { id: proxiedRequestId },
      select: {
        result: true,
        autoExecutionTargetUserDeviceId: true
      }
    })

    if (!existing || !isPendingResult(existing.result)) {
      return
    }

    const timeoutReason = existing.autoExecutionTargetUserDeviceId
      ? "iOS device did not report execution result within 90 seconds"
      : resultReason("TIMEOUT")

    const updated = await prisma.proxiedRequest.updateMany({
      where: {
        id: proxiedRequestId,
        result: {
          in: ["PENDING_USER_APPROVAL", "PENDING_EXECUTION"]
        }
      },
      data: {
        result: "TIMEOUT",
        resultReason: timeoutReason
      }
    })

    if (updated.count > 0) {
      logProxyDebug("pending timeout finalized request", {
        requestId: proxiedRequestId,
        resultReason: timeoutReason
      })
    }
  }, DEFAULT_POLL_TIMEOUT_MS)

  timeout.unref?.()
}

function scheduleAutoExecutionFallbackNotification(input: {
  proxiedRequestId: string
  userId: string
  targetUserDeviceId: string
  agentLabel: string
  action: string
  serviceName: string
}) {
  logProxyDebug("auto execution fallback scheduled", {
    requestId: input.proxiedRequestId,
    targetUserDeviceId: input.targetUserDeviceId,
    delayMs: AUTO_EXECUTION_FALLBACK_AFTER_MS
  })

  const timeout = setTimeout(async () => {
    const request = await prisma.proxiedRequest.findUnique({
      where: { id: input.proxiedRequestId },
      select: {
        result: true,
        autoExecutionTargetUserDeviceId: true
      }
    })

    if (!request || request.result !== "PENDING_EXECUTION") {
      logProxyDebug("auto execution fallback skipped because request is no longer pending", {
        requestId: input.proxiedRequestId,
        currentResult: request?.result ?? null
      })
      return
    }

    if (request.autoExecutionTargetUserDeviceId !== input.targetUserDeviceId) {
      logProxyDebug("auto execution fallback skipped because target device changed", {
        requestId: input.proxiedRequestId,
        expectedTargetUserDeviceId: input.targetUserDeviceId,
        currentTargetUserDeviceId: request.autoExecutionTargetUserDeviceId ?? null
      })
      return
    }

    logProxyDebug("auto execution fallback push dispatching", {
      requestId: input.proxiedRequestId,
      targetUserDeviceId: input.targetUserDeviceId
    })

    await sendAutoProxyExecutionNotification({
      userId: input.userId,
      targetUserDeviceId: input.targetUserDeviceId,
      requestId: input.proxiedRequestId,
      agentLabel: input.agentLabel,
      action: input.action,
      serviceName: input.serviceName,
      stage: "fallback"
    })
  }, AUTO_EXECUTION_FALLBACK_AFTER_MS)

  timeout.unref?.()
}

export function extractBearerToken(authorizationHeader?: string): string | null {
  if (!authorizationHeader) {
    return null
  }

  const [scheme, value] = authorizationHeader.split(" ")
  if (scheme?.toLowerCase() !== "bearer" || !value) {
    return null
  }

  return value
}

async function fetchAgentToken(token: string) {
  return prisma.agentToken.findUnique({
    where: { token },
    include: {
      permissions: {
        include: {
          endpoint: {
            include: {
              api: true
            }
          }
        }
      },
      user: true
    }
  })
}

type AgentTokenRecord = NonNullable<Awaited<ReturnType<typeof fetchAgentToken>>>
type AgentPermissionRecord = AgentTokenRecord["permissions"][number]

type ResolveResult =
  | {
      kind: "ok"
      agentToken: AgentTokenRecord
      permission: AgentPermissionRecord
      httpMethod: string | null
      endpointPath: string
    }
  | {
      kind: "error"
      response: ProxyResponse
    }

async function resolveProxyRequest(agentOpaqueToken: string, request: ProxyRequest): Promise<ResolveResult> {
  const endpointPath = normalizeEndpoint(request.endpoint)
  const requestedHttpMethod = request.method?.toUpperCase() ?? null

  const agentToken = await fetchAgentToken(agentOpaqueToken)
  if (!agentToken) {
    return {
      kind: "error",
      response: toProxyResponse({
        requestUrl: endpointPath,
        requestBody: request.body,
        responseBody: null,
        result: "NO_PERMISSION",
        resultReason: "Invalid agent token"
      })
    }
  }

  await prisma.agentToken.update({
    where: { id: agentToken.id },
    data: { lastUsedAt: new Date() }
  })

  if (agentToken.user.accessFrozenAt) {
    return {
      kind: "error",
      response: toProxyResponse({
        requestUrl: endpointPath,
        requestBody: request.body,
        responseBody: null,
        result: "BLOCKED",
        resultReason: "User access is frozen"
      })
    }
  }

  if (agentToken.isRevoked) {
    return {
      kind: "error",
      response: toProxyResponse({
        requestUrl: endpointPath,
        requestBody: request.body,
        responseBody: null,
        result: "EXPIRED",
        resultReason: "Agent token has been revoked"
      })
    }
  }

  if (agentToken.expiresAt && agentToken.expiresAt <= new Date()) {
    return {
      kind: "error",
      response: toProxyResponse({
        requestUrl: endpointPath,
        requestBody: request.body,
        responseBody: null,
        result: "EXPIRED",
        resultReason: "Agent token has expired"
      })
    }
  }

  const methodCompatiblePermissions = agentToken.permissions.filter((candidate) => {
    if (!matchesPath(candidate.endpoint.pathPattern, endpointPath)) {
      return false
    }

    if (!requestedHttpMethod) {
      return true
    }

    return candidate.endpoint.httpMethod?.toUpperCase() === requestedHttpMethod
  })

  if (!requestedHttpMethod && methodCompatiblePermissions.length > 1) {
    return {
      kind: "error",
      response: toProxyResponse({
        requestUrl: endpointPath,
        requestBody: request.body,
        responseBody: null,
        result: "NO_PERMISSION",
        resultReason: "Multiple actions match this endpoint path. Specify method explicitly."
      })
    }
  }

  const permission = methodCompatiblePermissions[0]

  if (!permission) {
    return {
      kind: "error",
      response: toProxyResponse({
        requestUrl: endpointPath,
        requestBody: request.body,
        responseBody: null,
        result: "NO_PERMISSION",
        resultReason: "No permission grants this endpoint path and method"
      })
    }
  }

  if (permission.endpoint.api.disabledAt) {
    return {
      kind: "error",
      response: toProxyResponse({
        requestUrl: endpointPath,
        requestBody: request.body,
        responseBody: null,
        result: "BLOCKED",
        resultReason: "API is temporarily disabled"
      })
    }
  }

  if (permission.endpoint.disabledAt) {
    return {
      kind: "error",
      response: toProxyResponse({
        requestUrl: endpointPath,
        requestBody: request.body,
        responseBody: null,
        result: "BLOCKED",
        resultReason: "Endpoint is temporarily disabled"
      })
    }
  }

  if (permission.expiresAt && permission.expiresAt <= new Date()) {
    return {
      kind: "error",
      response: toProxyResponse({
        requestUrl: endpointPath,
        requestBody: request.body,
        responseBody: null,
        result: "EXPIRED",
        resultReason: "Permission for this endpoint has expired"
      })
    }
  }

  if (permission.approvalMode === "BLOCK") {
    return {
      kind: "error",
      response: toProxyResponse({
        requestUrl: endpointPath,
        requestBody: request.body,
        responseBody: null,
        result: "BLOCKED",
        resultReason: "Permission mode is BLOCK for this endpoint"
      })
    }
  }

  return {
    kind: "ok",
    agentToken,
    permission,
    httpMethod: requestedHttpMethod ?? permission.endpoint.httpMethod?.toUpperCase() ?? null,
    endpointPath
  }
}

async function pickAutoExecutionTargetUserDeviceId(userApiConnectionId: string): Promise<string | null> {
  const states = await prisma.userApiConnectionDeviceState.findMany({
    where: {
      userApiConnectionId
    },
    include: {
      userDevice: {
        select: {
          id: true,
          platform: true,
          lastSeenAt: true,
          pushToken: true
        }
      }
    },
    orderBy: [
      {
        userDevice: {
          lastSeenAt: "desc"
        }
      }
    ]
  })

  const target = states.find(
    (state) =>
      state.permissionStatus === "GRANTED" &&
      state.userDevice.platform === "IOS" &&
      Boolean(state.userDevice.pushToken)
  )

  logProxyDebug("auto execution target selection completed", {
    userApiConnectionId,
    selectedUserDeviceId: target?.userDeviceId ?? null,
    candidateCount: states.length,
    candidates: states.slice(0, 8).map((state) => ({
      userDeviceId: state.userDeviceId,
      permissionStatus: state.permissionStatus,
      platform: state.userDevice.platform,
      hasPushToken: Boolean(state.userDevice.pushToken),
      lastSeenAt: state.userDevice.lastSeenAt?.toISOString() ?? null
    }))
  })

  return target?.userDeviceId ?? null
}

async function callUpstream(options: {
  baseUrl: string
  endpointPath: string
  method: string
  query?: Record<string, string | number | boolean>
  body?: Record<string, unknown>
  accessToken: string
}): Promise<{
  requestUrl: string
  responseBody: Record<string, unknown> | null
  result: ProxyResult
  resultReason: string
  upstreamStatus?: number
}> {
  const url = new URL(options.endpointPath, options.baseUrl)

  for (const [key, value] of Object.entries(options.query ?? {})) {
    url.searchParams.set(key, String(value))
  }

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 30_000)

  try {
    const init: RequestInit = {
      method: options.method,
      headers: {
        Authorization: `Bearer ${options.accessToken}`,
        "Content-Type": "application/json"
      },
      signal: controller.signal
    }

    if (options.body !== undefined) {
      init.body = JSON.stringify(options.body)
    }

    const response = await fetch(url.toString(), init)
    const text = await response.text()
    const responseBody = parseResponseBody(response.headers.get("content-type"), text)

    if (!response.ok) {
      return {
        requestUrl: url.toString(),
        responseBody,
        result: "UPSTREAM_ERROR",
        resultReason: resultReason("UPSTREAM_ERROR", response.status),
        upstreamStatus: response.status
      }
    }

    return {
      requestUrl: url.toString(),
      responseBody,
      result: "SUCCESS",
      resultReason: resultReason("SUCCESS"),
      upstreamStatus: response.status
    }
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      return {
        requestUrl: url.toString(),
        responseBody: null,
        result: "TIMEOUT",
        resultReason: "Upstream API timed out"
      }
    }

    return {
      requestUrl: url.toString(),
      responseBody: null,
      result: "UPSTREAM_ERROR",
      resultReason: resultReason("UPSTREAM_ERROR")
    }
  } finally {
    clearTimeout(timeout)
  }
}

export async function processProxyRequest(
  agentOpaqueToken: string,
  request: ProxyRequest
): Promise<ProxyResponse> {
  const resolved = await resolveProxyRequest(agentOpaqueToken, request)
  if (resolved.kind === "error") {
    return resolved.response
  }

  const { agentToken, permission, httpMethod, endpointPath } = resolved
  const executionLocation =
    permission.endpoint.executionLocation ?? permission.endpoint.api.defaultExecutionLocation

  const connection = await prisma.userApiConnection.findUnique({
    where: {
      userId_apiId: {
        userId: agentToken.userId,
        apiId: permission.endpoint.apiId
      }
    }
  })

  if (!connection || connection.status !== "ACTIVE" || connection.disabledAt) {
    return toProxyResponse({
      requestUrl: endpointPath,
      requestBody: request.body,
      responseBody: null,
      result: "UPSTREAM_ERROR",
      resultReason: "User has no active connection for this API"
    })
  }

  const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000)
  const recentRequestCount = await prisma.proxiedRequest.count({
    where: {
      agentTokenId: agentToken.id,
      createdAt: {
        gte: oneHourAgo
      }
    }
  })

  if (recentRequestCount >= agentToken.maxRequestsPerHour) {
    const rateLimitReason = `This token exceeded maxRequestsPerHour (${agentToken.maxRequestsPerHour})`
    const rateLimitedCreateData: Prisma.ProxiedRequestUncheckedCreateInput = {
      agentTokenId: agentToken.id,
      userApiConnectionId: connection.id,
      endpointId: permission.endpoint.id,
      httpMethod,
      requestUrl: endpointPath,
      result: "RATE_LIMITED",
      resultReason: rateLimitReason,
      apiConnectionCredentialVersionUsed: connection.credentialVersion
    }

    if (request.body !== undefined) {
      rateLimitedCreateData.requestBody = request.body as Prisma.InputJsonValue
    }

    if (request.threadId !== undefined) {
      rateLimitedCreateData.threadId = request.threadId
    }

    if (request.threadType !== undefined) {
      rateLimitedCreateData.threadType = request.threadType
    }

    await prisma.proxiedRequest.create({
      data: rateLimitedCreateData
    })

    return toProxyResponse({
      requestUrl: endpointPath,
      requestBody: request.body,
      responseBody: null,
      result: "RATE_LIMITED",
      resultReason: rateLimitReason,
      userContext: connection.userContext ?? undefined
    })
  }

  if (
    !hasRequiredConnectionScope({
      apiSlug: permission.endpoint.api.slug,
      endpointSlug: permission.endpoint.slug,
      grantedScopes: connection.scopes
    })
  ) {
    return toProxyResponse({
      requestUrl: endpointPath,
      requestBody: request.body,
      responseBody: null,
      result: "NO_PERMISSION",
      resultReason: "Connected Google account is missing required Calendar scope for this action"
    })
  }

  const isGoogleApi = permission.endpoint.api.slug.startsWith("google")
  let accessToken: string

  if (isGoogleApi) {
    const authResult = await googleAuthManager.getValidAccessToken(connection, permission.endpoint.api)
    logProxyDebug("google token check completed", {
      flow: "legacy-processProxyRequest",
      apiSlug: permission.endpoint.api.slug,
      userApiConnectionId: connection.id,
      connectionStatus: connection.status,
      connectionIsUsable: authResult.connectionIsUsable,
      refreshed: authResult.refreshed
    })

    if (!authResult.connectionIsUsable || !authResult.accessToken) {
      const failureMessage = googleConnectionFailureMessage(authResult.failureReason)
      logProxyDebug("google connection unusable during initial token retrieval", {
        flow: "legacy-processProxyRequest",
        apiSlug: permission.endpoint.api.slug,
        userApiConnectionId: connection.id,
        connectionStatus: connection.status,
        failureReason: authResult.failureReason ?? null
      })

      return toProxyResponse({
        requestUrl: endpointPath,
        requestBody: request.body,
        responseBody: null,
        result: "UPSTREAM_ERROR",
        resultReason: failureMessage
      })
    }
    accessToken = authResult.accessToken
  } else {
    try {
      accessToken = encryptionService.decrypt(
        Buffer.from(connection.encryptedAccessToken),
        Buffer.from(connection.accessTokenIv)
      )
    } catch {
      return toProxyResponse({
        requestUrl: endpointPath,
        requestBody: request.body,
        responseBody: null,
        result: "UPSTREAM_ERROR",
        resultReason: "Failed to decrypt upstream access token"
      })
    }
  }

  const requestStartedAt = Date.now()
  const serviceName = resolveServiceName(permission.endpoint.api.name, endpointPath)
  const isAutoIOSExecution = executionLocation === "IOS_DEVICE" && permission.approvalMode === "AUTO"

  const createData: Prisma.ProxiedRequestUncheckedCreateInput = {
    agentTokenId: agentToken.id,
    userApiConnectionId: connection.id,
    endpointId: permission.endpoint.id,
    httpMethod,
    requestUrl: endpointPath,
    result:
      executionLocation === "IOS_DEVICE"
        ? "PENDING_EXECUTION"
        : permission.approvalMode === "MANUAL"
          ? "PENDING_USER_APPROVAL"
          : "SUCCESS",
    resultReason:
      executionLocation === "IOS_DEVICE"
        ? resultReason("PENDING_EXECUTION")
        : permission.approvalMode === "MANUAL"
          ? resultReason("PENDING_USER_APPROVAL")
        : resultReason("SUCCESS"),
    apiConnectionCredentialVersionUsed: connection.credentialVersion
  }

  if (request.body !== undefined) {
    createData.requestBody = request.body as Prisma.InputJsonValue
  }

  if (request.threadId !== undefined) {
    createData.threadId = request.threadId
  }

  if (request.threadType !== undefined) {
    createData.threadType = request.threadType
  }

  if (isAutoIOSExecution) {
    const targetUserDeviceId = await pickAutoExecutionTargetUserDeviceId(connection.id)
    if (targetUserDeviceId) {
      createData.autoExecutionTargetUserDeviceId = targetUserDeviceId
      logProxyDebug("legacy iOS AUTO selected target device", {
        userApiConnectionId: connection.id,
        endpointSlug: permission.endpoint.slug,
        targetUserDeviceId
      })
    } else {
      createData.result = "UPSTREAM_ERROR"
      createData.resultReason = IOS_AUTO_NO_ELIGIBLE_DEVICE_REASON
      logProxyDebug("legacy iOS AUTO has no eligible target device", {
        userApiConnectionId: connection.id,
        endpointSlug: permission.endpoint.slug
      })
    }
  }

  const proxiedRequest = await prisma.proxiedRequest.create({
    data: createData
  })

  if (isAutoIOSExecution) {
    logProxyDebug("legacy iOS AUTO proxied request created", {
      requestId: proxiedRequest.id,
      status: proxiedRequest.result,
      resultReason: proxiedRequest.resultReason,
      targetUserDeviceId: proxiedRequest.autoExecutionTargetUserDeviceId ?? null
    })
  }

  if (permission.approvalMode === "AUTO") {
    if (isAutoIOSExecution) {
      if (proxiedRequest.result === "PENDING_EXECUTION" && proxiedRequest.autoExecutionTargetUserDeviceId) {
        logProxyDebug("legacy iOS AUTO sending silent execution push", {
          requestId: proxiedRequest.id,
          targetUserDeviceId: proxiedRequest.autoExecutionTargetUserDeviceId
        })

        await sendAutoProxyExecutionNotification({
          userId: agentToken.userId,
          targetUserDeviceId: proxiedRequest.autoExecutionTargetUserDeviceId,
          requestId: proxiedRequest.id,
          agentLabel: agentToken.label,
          action: permission.endpoint.slug,
          serviceName,
          stage: "silent"
        })

        scheduleAutoExecutionFallbackNotification({
          proxiedRequestId: proxiedRequest.id,
          userId: agentToken.userId,
          targetUserDeviceId: proxiedRequest.autoExecutionTargetUserDeviceId,
          agentLabel: agentToken.label,
          action: permission.endpoint.slug,
          serviceName
        })
      }
    } else {
      await sendAutoProxyInfoNotification({
        userId: agentToken.userId,
        requestId: proxiedRequest.id,
        agentLabel: agentToken.label,
        action: permission.endpoint.slug,
        serviceName
      })
    }
  }

  if (permission.approvalMode === "MANUAL") {
    const actionSummary = buildActionSummary(httpMethod, endpointPath, request.body)

    try {
      const approval = await createApprovalRequest({
        proxiedRequestId: proxiedRequest.id,
        userId: agentToken.userId,
        agentLabel: agentToken.label,
        endpointSlug: permission.endpoint.slug,
        actionSummary,
        serviceName: resolveServiceName(permission.endpoint.api.name, endpointPath)
      })

      const approvalStatus = await waitForApproval(approval.id)

      if (approvalStatus !== "APPROVED") {
        const denialResult: Extract<ProxyResult, "USER_DECLINED" | "TIMEOUT"> =
          approvalStatus === "DENIED" ? "USER_DECLINED" : "TIMEOUT"

        await prisma.proxiedRequest.update({
          where: { id: proxiedRequest.id },
          data: {
            result: denialResult,
            resultReason: resultReason(denialResult),
            durationMs: Date.now() - requestStartedAt
          }
        })

        return toProxyResponse({
          requestUrl: endpointPath,
          requestBody: request.body,
          responseBody: null,
          result: denialResult,
          resultReason: resultReason(denialResult),
          userContext: connection.userContext ?? undefined
        })
      }

      await prisma.proxiedRequest.update({
        where: { id: proxiedRequest.id },
        data: {
          result: "PENDING_EXECUTION",
          resultReason: resultReason("PENDING_EXECUTION")
        }
      })
    } catch (error) {
      await prisma.proxiedRequest.update({
        where: { id: proxiedRequest.id },
        data: {
          result: "UPSTREAM_ERROR",
          resultReason: error instanceof Error ? error.message : resultReason("UPSTREAM_ERROR"),
          durationMs: Date.now() - requestStartedAt
        }
      })

      return toProxyResponse({
        requestUrl: endpointPath,
        requestBody: request.body,
        responseBody: null,
        result: "UPSTREAM_ERROR",
        resultReason: "Failed during approval flow",
        userContext: connection.userContext ?? undefined
      })
    }
  }

  if (executionLocation === "IOS_DEVICE") {
    if (proxiedRequest.result !== "PENDING_EXECUTION") {
      return toProxyResponse({
        requestUrl: proxiedRequest.requestUrl,
        requestBody: request.body,
        responseBody: (proxiedRequest.responseBody as Record<string, unknown> | null) ?? null,
        result: proxiedRequest.result as ProxyResult,
        resultReason: proxiedRequest.resultReason ?? resultReason(proxiedRequest.result as ProxyResult),
        userContext: connection.userContext ?? undefined
      })
    }

    const completed = await waitForDeviceExecution(proxiedRequest.id)

    if (!completed) {
      await prisma.proxiedRequest.update({
        where: { id: proxiedRequest.id },
        data: {
          result: "TIMEOUT",
          resultReason: "iOS device did not report execution result within 90 seconds",
          durationMs: Date.now() - requestStartedAt
        }
      })

      return toProxyResponse({
        requestUrl: endpointPath,
        requestBody: request.body,
        responseBody: null,
        result: "TIMEOUT",
        resultReason: "iOS device did not report execution result within 90 seconds",
        userContext: connection.userContext ?? undefined
      })
    }

    return toProxyResponse({
      requestUrl: completed.requestUrl,
      requestBody: request.body,
      responseBody: completed.responseBody,
      result: completed.result,
      resultReason: completed.resultReason,
      userContext: connection.userContext ?? undefined
    })
  }

  let upstreamResponse = await callUpstream({
    baseUrl: permission.endpoint.api.baseUrl,
    endpointPath,
    method: httpMethod ?? "GET",
    ...(request.query !== undefined ? { query: request.query } : {}),
    ...(request.body !== undefined ? { body: request.body } : {}),
    accessToken
  })

  if (isGoogleApi && upstreamResponse.result === "UPSTREAM_ERROR" && upstreamResponse.upstreamStatus === 401) {
    const refreshResult = await googleAuthManager.refreshAndGetAccessToken(connection, permission.endpoint.api)
    logProxyDebug("google refresh attempted after upstream 401", {
      flow: "legacy-processProxyRequest",
      apiSlug: permission.endpoint.api.slug,
      userApiConnectionId: connection.id,
      connectionIsUsable: refreshResult.connectionIsUsable,
      refreshed: refreshResult.refreshed
    })

    if (refreshResult.connectionIsUsable && refreshResult.accessToken) {
      upstreamResponse = await callUpstream({
        baseUrl: permission.endpoint.api.baseUrl,
        endpointPath,
        method: httpMethod ?? "GET",
        ...(request.query !== undefined ? { query: request.query } : {}),
        ...(request.body !== undefined ? { body: request.body } : {}),
        accessToken: refreshResult.accessToken
      })
    } else {
      const failureMessage = googleConnectionFailureMessage(refreshResult.failureReason)
      logProxyDebug("google refresh failed after upstream 401", {
        flow: "legacy-processProxyRequest",
        apiSlug: permission.endpoint.api.slug,
        userApiConnectionId: connection.id,
        failureReason: refreshResult.failureReason ?? null
      })

      upstreamResponse = {
        requestUrl: endpointPath,
        responseBody: null,
        result: "UPSTREAM_ERROR",
        resultReason: failureMessage
      }
    }
  }

  const updateData: Prisma.ProxiedRequestUncheckedUpdateInput = {
    requestUrl: upstreamResponse.requestUrl,
    result: upstreamResponse.result,
    resultReason: upstreamResponse.resultReason,
    durationMs: Date.now() - requestStartedAt
  }

  if (upstreamResponse.responseBody !== null) {
    updateData.responseBody = upstreamResponse.responseBody as Prisma.InputJsonValue
  }

  await prisma.proxiedRequest.update({
    where: { id: proxiedRequest.id },
    data: updateData
  })

  return toProxyResponse({
    requestUrl: upstreamResponse.requestUrl,
    requestBody: request.body,
    responseBody: upstreamResponse.responseBody,
    result: upstreamResponse.result,
    resultReason: upstreamResponse.resultReason,
    userContext: connection.userContext ?? undefined
  })
}

async function executeProxiedRequestById(proxiedRequestId: string): Promise<void> {
  const proxiedRequest = await prisma.proxiedRequest.findUnique({
    where: { id: proxiedRequestId },
    include: {
      endpoint: {
        include: {
          api: true
        }
      },
      userApiConnection: true,
      approvalRequest: true
    }
  })

  if (!proxiedRequest || proxiedRequest.result !== "PENDING_EXECUTION" || !proxiedRequest.endpoint) {
    return
  }

  const permission = await prisma.agentPermission.findUnique({
    where: {
      agentTokenId_endpointId: {
        agentTokenId: proxiedRequest.agentTokenId,
        endpointId: proxiedRequest.endpointId!
      }
    }
  })

  if (!permission) {
    await prisma.proxiedRequest.update({
      where: { id: proxiedRequest.id },
      data: {
        result: "NO_PERMISSION",
        resultReason: "Permission grant no longer exists for this endpoint"
      }
    })
    return
  }

  if (permission.expiresAt && permission.expiresAt <= new Date()) {
    await prisma.proxiedRequest.update({
      where: { id: proxiedRequest.id },
      data: {
        result: "EXPIRED",
        resultReason: "Permission for this endpoint has expired"
      }
    })
    return
  }

  if (permission.approvalMode === "BLOCK") {
    await prisma.proxiedRequest.update({
      where: { id: proxiedRequest.id },
      data: {
        result: "BLOCKED",
        resultReason: "Permission mode is BLOCK for this endpoint"
      }
    })
    return
  }

  if (permission.approvalMode === "MANUAL" && proxiedRequest.approvalRequest?.status !== "APPROVED") {
    return
  }

  const executionLocation =
    proxiedRequest.endpoint.executionLocation ?? proxiedRequest.endpoint.api.defaultExecutionLocation

  if (executionLocation === "IOS_DEVICE") {
    return
  }

  if (
    !hasRequiredConnectionScope({
      apiSlug: proxiedRequest.endpoint.api.slug,
      endpointSlug: proxiedRequest.endpoint.slug,
      grantedScopes: proxiedRequest.userApiConnection.scopes
    })
  ) {
    await prisma.proxiedRequest.update({
      where: { id: proxiedRequest.id },
      data: {
        result: "NO_PERMISSION",
        resultReason: "Connected Google account is missing required Calendar scope for this action"
      }
    })
    return
  }

  const isGoogleApi = proxiedRequest.endpoint.api.slug.startsWith("google")
  let accessToken: string

  if (isGoogleApi) {
    const authResult = await googleAuthManager.getValidAccessToken(
      proxiedRequest.userApiConnection,
      proxiedRequest.endpoint.api
    )
    logProxyDebug("google token check completed", {
      flow: "async-executeProxiedRequestById",
      proxiedRequestId: proxiedRequest.id,
      apiSlug: proxiedRequest.endpoint.api.slug,
      userApiConnectionId: proxiedRequest.userApiConnection.id,
      connectionStatus: proxiedRequest.userApiConnection.status,
      connectionIsUsable: authResult.connectionIsUsable,
      refreshed: authResult.refreshed
    })

    if (!authResult.connectionIsUsable || !authResult.accessToken) {
      const failureMessage = googleConnectionFailureMessage(authResult.failureReason)
      logProxyDebug("google connection unusable during initial token retrieval", {
        flow: "async-executeProxiedRequestById",
        proxiedRequestId: proxiedRequest.id,
        apiSlug: proxiedRequest.endpoint.api.slug,
        userApiConnectionId: proxiedRequest.userApiConnection.id,
        connectionStatus: proxiedRequest.userApiConnection.status,
        failureReason: authResult.failureReason ?? null
      })

      await prisma.proxiedRequest.update({
        where: { id: proxiedRequest.id },
        data: {
          result: "UPSTREAM_ERROR",
          resultReason: failureMessage
        }
      })
      return
    }
    accessToken = authResult.accessToken
  } else {
    try {
      accessToken = encryptionService.decrypt(
        Buffer.from(proxiedRequest.userApiConnection.encryptedAccessToken),
        Buffer.from(proxiedRequest.userApiConnection.accessTokenIv)
      )
    } catch {
      await prisma.proxiedRequest.update({
        where: { id: proxiedRequest.id },
        data: {
          result: "UPSTREAM_ERROR",
          resultReason: "Failed to decrypt upstream access token"
        }
      })
      return
    }
  }

  const requestStartedAt = proxiedRequest.createdAt.getTime()
  const parsedRequestUrl = parseRequestUrlPath(proxiedRequest.requestUrl)
  const storedRequestBody = (proxiedRequest.requestBody as Record<string, unknown> | null) ?? null
  let upstreamResponse = await callUpstream({
    baseUrl: proxiedRequest.endpoint.api.baseUrl,
    endpointPath: parsedRequestUrl.endpointPath,
    method: proxiedRequest.httpMethod ?? "GET",
    query: parsedRequestUrl.query,
    ...(storedRequestBody !== null ? { body: storedRequestBody } : {}),
    accessToken
  })

  if (isGoogleApi && upstreamResponse.result === "UPSTREAM_ERROR" && upstreamResponse.upstreamStatus === 401) {
    const refreshResult = await googleAuthManager.refreshAndGetAccessToken(
      proxiedRequest.userApiConnection,
      proxiedRequest.endpoint.api
    )
    logProxyDebug("google refresh attempted after upstream 401", {
      flow: "async-executeProxiedRequestById",
      proxiedRequestId: proxiedRequest.id,
      apiSlug: proxiedRequest.endpoint.api.slug,
      userApiConnectionId: proxiedRequest.userApiConnection.id,
      connectionIsUsable: refreshResult.connectionIsUsable,
      refreshed: refreshResult.refreshed
    })

    if (refreshResult.connectionIsUsable && refreshResult.accessToken) {
      upstreamResponse = await callUpstream({
        baseUrl: proxiedRequest.endpoint.api.baseUrl,
        endpointPath: parsedRequestUrl.endpointPath,
        method: proxiedRequest.httpMethod ?? "GET",
        query: parsedRequestUrl.query,
        ...(storedRequestBody !== null ? { body: storedRequestBody } : {}),
        accessToken: refreshResult.accessToken
      })
    } else {
      const failureMessage = googleConnectionFailureMessage(refreshResult.failureReason)
      logProxyDebug("google refresh failed after upstream 401", {
        flow: "async-executeProxiedRequestById",
        proxiedRequestId: proxiedRequest.id,
        apiSlug: proxiedRequest.endpoint.api.slug,
        userApiConnectionId: proxiedRequest.userApiConnection.id,
        failureReason: refreshResult.failureReason ?? null
      })

      upstreamResponse = {
        requestUrl: proxiedRequest.requestUrl,
        responseBody: null,
        result: "UPSTREAM_ERROR",
        resultReason: failureMessage
      }
    }
  }

  const updateData: Prisma.ProxiedRequestUncheckedUpdateInput = {
    requestUrl: upstreamResponse.requestUrl,
    result: upstreamResponse.result,
    resultReason: upstreamResponse.resultReason,
    durationMs: Date.now() - requestStartedAt
  }

  if (upstreamResponse.responseBody !== null) {
    updateData.responseBody = upstreamResponse.responseBody as Prisma.InputJsonValue
  }

  await prisma.proxiedRequest.update({
    where: { id: proxiedRequest.id },
    data: updateData
  })
}

export function triggerProxyRequestExecution(proxiedRequestId: string) {
  void executeProxiedRequestById(proxiedRequestId)
}

export async function createProxyRequest(
  agentOpaqueToken: string,
  request: ProxyRequest
): Promise<{ response?: ProxySubmitResponse; errorStatus?: number; errorMessage?: string }> {
  const resolved = await resolveProxyRequest(agentOpaqueToken, request)
  if (resolved.kind === "error") {
    const isAuthError =
      resolved.response.resultReason === "Invalid agent token" ||
      resolved.response.resultReason === "Agent token has been revoked" ||
      resolved.response.resultReason === "Agent token has expired"

    return {
      errorStatus: isAuthError ? 401 : 403,
      errorMessage: resolved.response.resultReason
    }
  }

  const { agentToken, permission, httpMethod, endpointPath } = resolved
  const executionLocation =
    permission.endpoint.executionLocation ?? permission.endpoint.api.defaultExecutionLocation
  const isAutoIOSExecution = executionLocation === "IOS_DEVICE" && permission.approvalMode === "AUTO"

  const connection = await prisma.userApiConnection.findUnique({
    where: {
      userId_apiId: {
        userId: agentToken.userId,
        apiId: permission.endpoint.apiId
      }
    }
  })

  if (!connection) {
    return {
      errorStatus: 409,
      errorMessage: "User has no connection for this API"
    }
  }

  const requestPathWithQuery = buildRequestUrlPath(endpointPath, request.query)
  const pendingPollIntervalMs = resolvePendingPollIntervalMs({
    approvalMode: permission.approvalMode as ApprovalMode,
    executionLocation,
    endpointPollIntervalMs: permission.endpoint.autoPollIntervalMs ?? null,
    providerPollIntervalMs: permission.endpoint.api.defaultAutoPollIntervalMs ?? null
  })
  const createData: Prisma.ProxiedRequestUncheckedCreateInput = {
    agentTokenId: agentToken.id,
    userApiConnectionId: connection.id,
    endpointId: permission.endpoint.id,
    httpMethod,
    requestUrl: requestPathWithQuery,
    result: permission.approvalMode === "MANUAL" ? "PENDING_USER_APPROVAL" : "PENDING_EXECUTION",
    resultReason:
      permission.approvalMode === "MANUAL"
        ? resultReason("PENDING_USER_APPROVAL")
        : resultReason("PENDING_EXECUTION"),
    pendingPollIntervalMs,
    apiConnectionCredentialVersionUsed: connection.credentialVersion
  }

  if (request.body !== undefined) {
    createData.requestBody = request.body as Prisma.InputJsonValue
  }

  if (request.threadId !== undefined) {
    createData.threadId = request.threadId
  }

  if (request.threadType !== undefined) {
    createData.threadType = request.threadType
  }

  const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000)
  const recentRequestCount = await prisma.proxiedRequest.count({
    where: {
      agentTokenId: agentToken.id,
      createdAt: {
        gte: oneHourAgo
      }
    }
  })

  if (recentRequestCount >= agentToken.maxRequestsPerHour) {
    createData.result = "RATE_LIMITED"
    createData.resultReason = `This token exceeded maxRequestsPerHour (${agentToken.maxRequestsPerHour})`
  }

  if (!connection || connection.status !== "ACTIVE" || connection.disabledAt) {
    createData.result = "UPSTREAM_ERROR"
    createData.resultReason = "User has no active connection for this API"
  }

  if (
    isPendingResult(createData.result as ProxyResult) &&
    !hasRequiredConnectionScope({
      apiSlug: permission.endpoint.api.slug,
      endpointSlug: permission.endpoint.slug,
      grantedScopes: connection.scopes
    })
  ) {
    createData.result = "NO_PERMISSION"
    createData.resultReason = "Connected Google account is missing required Calendar scope for this action"
  }

  if (isAutoIOSExecution && createData.result === "PENDING_EXECUTION") {
    const targetUserDeviceId = await pickAutoExecutionTargetUserDeviceId(connection.id)
    if (targetUserDeviceId) {
      createData.autoExecutionTargetUserDeviceId = targetUserDeviceId
      logProxyDebug("iOS AUTO selected target device", {
        userApiConnectionId: connection.id,
        endpointSlug: permission.endpoint.slug,
        targetUserDeviceId
      })
    } else {
      createData.result = "UPSTREAM_ERROR"
      createData.resultReason = IOS_AUTO_NO_ELIGIBLE_DEVICE_REASON
      logProxyDebug("iOS AUTO has no eligible target device", {
        userApiConnectionId: connection.id,
        endpointSlug: permission.endpoint.slug
      })
    }
  }

  const proxiedRequest = await prisma.proxiedRequest.create({
    data: createData
  })

  if (isAutoIOSExecution) {
    logProxyDebug("iOS AUTO proxied request created", {
      requestId: proxiedRequest.id,
      status: proxiedRequest.result,
      resultReason: proxiedRequest.resultReason,
      targetUserDeviceId: proxiedRequest.autoExecutionTargetUserDeviceId ?? null
    })
  }

  if (!isPendingResult(createData.result as ProxyResult)) {
    if (isAutoIOSExecution) {
      logProxyDebug("iOS AUTO request resolved immediately (non-pending)", {
        requestId: proxiedRequest.id,
        status: createData.result,
        resultReason: createData.resultReason
      })
    }

    return {
      response: toProxySubmitResponse({
        requestId: proxiedRequest.id,
        status: createData.result as ProxyResult,
        recommendedPollIntervalMs: 0
      })
    }
  }

  if (permission.approvalMode === "MANUAL") {
    const actionSummary = buildActionSummary(httpMethod, endpointPath, request.body)

    try {
      await createApprovalRequest({
        proxiedRequestId: proxiedRequest.id,
        userId: agentToken.userId,
        agentLabel: agentToken.label,
        endpointSlug: permission.endpoint.slug,
        actionSummary,
        serviceName: resolveServiceName(permission.endpoint.api.name, endpointPath),
        timeoutMs: DEFAULT_POLL_TIMEOUT_MS
      })
    } catch {
      await prisma.proxiedRequest.update({
        where: { id: proxiedRequest.id },
        data: {
          result: "UPSTREAM_ERROR",
          resultReason: "Failed during approval flow"
        }
      })

      return {
        response: toProxySubmitResponse({
          requestId: proxiedRequest.id,
          status: "UPSTREAM_ERROR",
          recommendedPollIntervalMs: 0
        })
      }
    }

    schedulePendingRequestTimeout(proxiedRequest.id)
    return {
      response: toProxySubmitResponse({
        requestId: proxiedRequest.id,
        status: "PENDING_USER_APPROVAL",
        recommendedPollIntervalMs: proxiedRequest.pendingPollIntervalMs
      })
    }
  }

  const serviceName = resolveServiceName(permission.endpoint.api.name, endpointPath)

  if (isAutoIOSExecution) {
    if (!proxiedRequest.autoExecutionTargetUserDeviceId) {
      await prisma.proxiedRequest.update({
        where: { id: proxiedRequest.id },
        data: {
          result: "UPSTREAM_ERROR",
          resultReason: IOS_AUTO_NO_ELIGIBLE_DEVICE_REASON
        }
      })

      logProxyDebug("iOS AUTO request failed before push (missing target on created request)", {
        requestId: proxiedRequest.id
      })

      return {
        response: toProxySubmitResponse({
          requestId: proxiedRequest.id,
          status: "UPSTREAM_ERROR",
          recommendedPollIntervalMs: 0
        })
      }
    }

    logProxyDebug("iOS AUTO sending silent execution push", {
      requestId: proxiedRequest.id,
      targetUserDeviceId: proxiedRequest.autoExecutionTargetUserDeviceId
    })

    await sendAutoProxyExecutionNotification({
      userId: agentToken.userId,
      targetUserDeviceId: proxiedRequest.autoExecutionTargetUserDeviceId,
      requestId: proxiedRequest.id,
      agentLabel: agentToken.label,
      action: permission.endpoint.slug,
      serviceName,
      stage: "silent"
    })

    scheduleAutoExecutionFallbackNotification({
      proxiedRequestId: proxiedRequest.id,
      userId: agentToken.userId,
      targetUserDeviceId: proxiedRequest.autoExecutionTargetUserDeviceId,
      agentLabel: agentToken.label,
      action: permission.endpoint.slug,
      serviceName
    })

    schedulePendingRequestTimeout(proxiedRequest.id)
    return {
      response: toProxySubmitResponse({
        requestId: proxiedRequest.id,
        status: "PENDING_EXECUTION",
        recommendedPollIntervalMs: proxiedRequest.pendingPollIntervalMs
      })
    }
  }

  if (permission.approvalMode === "AUTO") {
    await sendAutoProxyInfoNotification({
      userId: agentToken.userId,
      requestId: proxiedRequest.id,
      agentLabel: agentToken.label,
      action: permission.endpoint.slug,
      serviceName
    })
  }

  if (executionLocation === "IOS_DEVICE") {
    schedulePendingRequestTimeout(proxiedRequest.id)
    return {
      response: toProxySubmitResponse({
        requestId: proxiedRequest.id,
        status: "PENDING_EXECUTION",
        recommendedPollIntervalMs: proxiedRequest.pendingPollIntervalMs
      })
    }
  }

  triggerProxyRequestExecution(proxiedRequest.id)

  return {
    response: toProxySubmitResponse({
      requestId: proxiedRequest.id,
      status: "PENDING_EXECUTION",
      recommendedPollIntervalMs: proxiedRequest.pendingPollIntervalMs
    })
  }
}

export async function getProxyRequestResult(
  agentOpaqueToken: string,
  requestId: string
): Promise<{ response: ProxyResultPollResponse | null; unauthorized: boolean }> {
  const token = await prisma.agentToken.findUnique({
    where: { token: agentOpaqueToken },
    select: {
      id: true,
      isRevoked: true,
      expiresAt: true
    }
  })

  if (!token || token.isRevoked || (token.expiresAt && token.expiresAt <= new Date())) {
    return {
      response: null,
      unauthorized: true
    }
  }

  const request = await prisma.proxiedRequest.findUnique({
    where: { id: requestId },
    include: {
      userApiConnection: {
        select: {
          userContext: true
        }
      }
    }
  })

  if (!request || request.agentTokenId !== token.id) {
    return {
      response: null,
      unauthorized: false
    }
  }

  const status = request.result as ProxyResult
  if (isPendingResult(status)) {
    if (request.autoExecutionTargetUserDeviceId) {
      logProxyDebug("iOS AUTO poll returned pending", {
        requestId: request.id,
        pollAgainAfterMs: request.pendingPollIntervalMs,
        targetUserDeviceId: request.autoExecutionTargetUserDeviceId,
        resultReason: request.resultReason ?? null
      })
    }

    return {
      response: toProxyPollResponse({
        status,
        pollAgainAfterMs: request.pendingPollIntervalMs
      }),
      unauthorized: false
    }
  }

  if (request.autoExecutionTargetUserDeviceId) {
    logProxyDebug("iOS AUTO poll returned terminal status", {
      requestId: request.id,
      status,
      resultReason: request.resultReason ?? null,
      targetUserDeviceId: request.autoExecutionTargetUserDeviceId
    })
  }

  return {
    response: toProxyPollResponse({
      status,
      result: toProxyResultEnvelope({
        requestUrl: request.requestUrl,
        requestBody: (request.requestBody as Record<string, unknown> | null) ?? null,
        responseBody: (request.responseBody as Record<string, unknown> | null) ?? null,
        resultReason: request.resultReason ?? resultReason(status),
        userContext: request.userApiConnection.userContext ?? null
      })
    }),
    unauthorized: false
  }
}

export async function getAgentPermissions(
  agentOpaqueToken: string
): Promise<AgentPermissionsResponse | null> {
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

  return {
    agentLabel: token.label,
    platform: token.platform,
    tokenExpiresAt: token.expiresAt?.toISOString() ?? null,
    permissions: token.permissions.map((permission) => {
      const endpointContractKey = `${permission.endpoint.api.slug}:${permission.endpoint.slug}`
      const contract = ENDPOINT_CONTRACTS_BY_KEY.get(endpointContractKey)

      return {
        apiName: permission.endpoint.api.name,
        apiSlug: permission.endpoint.api.slug,
        endpointSlug: permission.endpoint.slug,
        endpointContractKey,
        endpointDescription: permission.endpoint.description,
        httpMethod: permission.endpoint.httpMethod ?? null,
        method: permission.endpoint.httpMethod ?? "ACTION",
        approvalMode: permission.approvalMode as ApprovalMode,
        permissionExpiresAt: permission.expiresAt?.toISOString() ?? null,
        ...(contract?.requestBodySchemaId !== undefined ? { requestBodySchemaId: contract.requestBodySchemaId } : {}),
        ...(contract?.querySchemaId !== undefined ? { querySchemaId: contract.querySchemaId } : {}),
        ...(contract?.responseSchemaId ? { responseSchemaId: contract.responseSchemaId } : {})
      }
    })
  }
}

import { prisma, Prisma, type ProxiedRequestResult } from "@snip/db"
import type {
  AgentPermissionsResponse,
  ApprovalMode,
  ProxyRequest,
  ProxyResponse,
  ProxyResult
} from "@snip/shared"
import { createApprovalRequest, waitForApproval } from "./approval.service.js"
import { matchesPath } from "../lib/endpointMatcher.js"
import { encryptionService } from "./encryption.service.js"
import { googleAuthManager } from "./google-auth.service.js"

function normalizeEndpoint(endpoint: string): string {
  if (!endpoint.startsWith("/")) {
    return `/${endpoint}`
  }
  return endpoint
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
    case "PENDING":
      return "Pending user approval"
  }

  return "Unknown result"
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

    if (item.result !== "PENDING") {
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
  const state = await prisma.userApiConnectionDeviceState.findFirst({
    where: {
      userApiConnectionId,
      permissionStatus: "GRANTED",
      canBackgroundExecute: true
    },
    include: {
      userDevice: true
    },
    orderBy: [
      {
        userDevice: {
          lastSeenAt: "desc"
        }
      }
    ]
  })

  return state?.userDeviceId ?? null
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
    if (!authResult.connectionIsUsable || !authResult.accessToken) {
      return toProxyResponse({
        requestUrl: endpointPath,
        requestBody: request.body,
        responseBody: null,
        result: "UPSTREAM_ERROR",
        resultReason: "Google OAuth connection is no longer valid. Reconnect the account."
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

  const createData: Prisma.ProxiedRequestUncheckedCreateInput = {
    agentTokenId: agentToken.id,
    userApiConnectionId: connection.id,
    endpointId: permission.endpoint.id,
    httpMethod,
    requestUrl: endpointPath,
    result: executionLocation === "IOS_DEVICE" || permission.approvalMode === "MANUAL" ? "PENDING" : "SUCCESS",
    resultReason:
      executionLocation === "IOS_DEVICE" || permission.approvalMode === "MANUAL"
        ? resultReason("PENDING")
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

  if (executionLocation === "IOS_DEVICE" && permission.approvalMode === "AUTO") {
    const targetUserDeviceId = await pickAutoExecutionTargetUserDeviceId(connection.id)
    if (targetUserDeviceId) {
      createData.autoExecutionTargetUserDeviceId = targetUserDeviceId
    }
  }

  const proxiedRequest = await prisma.proxiedRequest.create({
    data: createData
  })

  if (permission.approvalMode === "MANUAL") {
    const actionSummary = buildActionSummary(httpMethod, endpointPath, request.body)

    try {
      const approval = await createApprovalRequest({
        proxiedRequestId: proxiedRequest.id,
        userId: agentToken.userId,
        agentLabel: agentToken.label,
        endpointSlug: permission.endpoint.slug,
        actionSummary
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
      upstreamResponse = {
        requestUrl: endpointPath,
        responseBody: null,
        result: "UPSTREAM_ERROR",
        resultReason: "Google OAuth connection is no longer valid. Reconnect the account."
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
    permissions: token.permissions.map((permission) => ({
      apiName: permission.endpoint.api.name,
      apiSlug: permission.endpoint.api.slug,
      endpointSlug: permission.endpoint.slug,
      endpointDescription: permission.endpoint.description,
      httpMethod: permission.endpoint.httpMethod ?? null,
      method: permission.endpoint.httpMethod ?? "ACTION",
      approvalMode: permission.approvalMode as ApprovalMode,
      permissionExpiresAt: permission.expiresAt?.toISOString() ?? null
    }))
  }
}

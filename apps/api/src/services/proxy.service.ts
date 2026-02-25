import { prisma, Prisma, type OperationRequestResult } from "@snip/db"
import type {
  ProxyResultEnvelope,
  ProxyResultPollResponse,
  ProxyResult,
  ProxySubmitResponse
} from "@snip/shared"
import { createApprovalRequest } from "./approval.service.js"
import { googleAuthManager } from "./google-auth.service.js"
import {
  resolveServiceName,
  sendAutoProxyExecutionNotification,
  sendAutoProxyInfoNotification
} from "./proxy-notification.service.js"
import {
  findAgentClientCredentialByBearerToken,
  findAgentClientCredentialByBearerTokenWithPermissions,
  touchAgentClientUsage
} from "./agent-client-auth.service.js"

const DEFAULT_POLL_TIMEOUT_MS = 90_000
const DEFAULT_AUTO_POLL_INTERVAL_MS = 1000
const DEFAULT_MANUAL_OR_DEVICE_POLL_INTERVAL_MS = 2000
const AUTO_EXECUTION_FALLBACK_AFTER_MS = 15_000
const IOS_AUTO_NO_ELIGIBLE_DEVICE_REASON =
  "No eligible iOS device with permission and push token is available for automatic execution"

type CreateOperationRequestInput = {
  operationKey: string
  method?: string | null
  requestUrl?: string | null
  requestBody?: Record<string, unknown>
  query?: Record<string, string | number | boolean>
  threadId?: string
  threadType?: string
}

type CreateOperationRequestResult = {
  response: ProxySubmitResponse | null
  errorStatus?: number
  errorMessage?: string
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

function resultReason(result: OperationRequestResult | ProxyResult, upstreamStatus?: number): string {
  switch (result) {
    case "SUCCESS":
      return "Request completed successfully"
    case "NO_PERMISSION":
      return "The agent client does not have permission for this operation"
    case "BLOCKED":
      return "This operation is blocked for the current agent client"
    case "RATE_LIMITED":
      return "This token exceeded its maximum request volume"
    case "EXPIRED":
      return "The token or permission is expired"
    case "UNSUPPORTED_OPERATION":
      return "Operation key is not supported by this app version"
    case "USER_DECLINED":
      return "The user denied the approval request"
    case "TIMEOUT":
      return "User did not respond to approval request within 90 seconds"
    case "UPSTREAM_ERROR":
      return upstreamStatus
        ? `Upstream API returned HTTP ${upstreamStatus}`
        : "The upstream API request failed"
    case "UPSTREAM_AUTH_EXPIRED":
      return "Connection credentials expired and must be reauthorized"
    case "PENDING_USER_APPROVAL":
      return "Pending user approval"
    case "PENDING_EXECUTION":
      return "Pending execution"
  }

  return "Unknown result"
}

function isPendingResult(status: OperationRequestResult | ProxyResult): boolean {
  return status === "PENDING_USER_APPROVAL" || status === "PENDING_EXECUTION"
}

function buildUpstreamAuthExpiredReason(apiName: string): string {
  return `${apiName} connection needs to be reauthorized in Snip.`
}

function buildUpstreamAuthExpiredBody(apiSlug: string, reason: string): Prisma.InputJsonValue {
  return {
    error: "upstream_auth_expired",
    apiSlug,
    reason
  } as Prisma.InputJsonValue
}

async function setCredentialNeedsReauth(input: {
  userApiConnectionId: string
  existingNeedsReauthSince: Date | null
}) {
  await prisma.userApiConnectionCredential.updateMany({
    where: {
      userApiConnectionId: input.userApiConnectionId,
      credentialType: "OAUTH2"
    },
    data: {
      status: "NEEDS_REAUTH",
      needsReauthSince: input.existingNeedsReauthSince ?? new Date()
    }
  })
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

function toProxyPollResponse(input: {
  status: ProxyResult
  pendingPollIntervalMs: number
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
      pollAgainAfterMs: input.pendingPollIntervalMs
    }
  }

  return {
    status: input.status,
    completionState,
    pollAgainAfterMs: 0,
    ...(input.result ? { result: input.result } : {})
  }
}

function schedulePendingRequestTimeout(operationRequestId: string) {
  setTimeout(async () => {
    const existing = await prisma.operationRequest.findUnique({
      where: { id: operationRequestId },
      select: {
        id: true,
        result: true
      }
    })

    if (!existing || !isPendingResult(existing.result)) {
      return
    }

    await prisma.operationRequest.updateMany({
      where: {
        id: operationRequestId,
        result: {
          in: ["PENDING_USER_APPROVAL", "PENDING_EXECUTION"]
        }
      },
      data: {
        result: "TIMEOUT",
        resultReason: resultReason("TIMEOUT"),
        durationMs: DEFAULT_POLL_TIMEOUT_MS
      }
    })
  }, DEFAULT_POLL_TIMEOUT_MS)
}

function scheduleAutoExecutionFallbackNotification(input: {
  operationRequestId: string
  userId: string
  targetUserDeviceId: string
  agentLabel: string
  action: string
  serviceName: string
}) {
  setTimeout(async () => {
    const request = await prisma.operationRequest.findUnique({
      where: { id: input.operationRequestId },
      select: {
        result: true
      }
    })

    if (!request || request.result !== "PENDING_EXECUTION") {
      return
    }

    await sendAutoProxyExecutionNotification({
      userId: input.userId,
      targetUserDeviceId: input.targetUserDeviceId,
      requestId: input.operationRequestId,
      agentLabel: input.agentLabel,
      action: input.action,
      serviceName: input.serviceName,
      stage: "fallback"
    })
  }, AUTO_EXECUTION_FALLBACK_AFTER_MS)
}

async function findEligibleIOSExecutionTarget(input: {
  userApiConnectionId: string
  userId: string
}): Promise<string | null> {
  const state = await prisma.userApiConnectionDeviceState.findFirst({
    where: {
      userApiConnectionId: input.userApiConnectionId,
      permissionStatus: "GRANTED",
      canBackgroundExecute: true,
      userDevice: {
        userId: input.userId,
        platform: "IOS",
        pushToken: {
          not: null
        }
      }
    },
    include: {
      userDevice: {
        select: {
          id: true,
          lastSeenAt: true
        }
      }
    },
    orderBy: {
      userDevice: {
        lastSeenAt: "desc"
      }
    }
  })

  return state?.userDevice.id ?? null
}

function effectiveExecutionLocation(input: {
  operationExecutionLocation: "SERVER_PROVIDER" | "IOS_DEVICE" | null
  apiDefaultExecutionLocation: "SERVER_PROVIDER" | "IOS_DEVICE"
}): "SERVER_PROVIDER" | "IOS_DEVICE" {
  return input.operationExecutionLocation ?? input.apiDefaultExecutionLocation
}

export function extractBearerToken(authorizationHeader?: string): string | null {
  if (!authorizationHeader) {
    return null
  }
  const [scheme, value] = authorizationHeader.split(" ")
  if (!scheme || !value || scheme.toLowerCase() !== "bearer") {
    return null
  }
  return value
}

export async function createOperationRequest(
  agentOpaqueToken: string,
  input: CreateOperationRequestInput
): Promise<CreateOperationRequestResult> {
  const credential = await findAgentClientCredentialByBearerTokenWithPermissions(agentOpaqueToken)

  if (
    !credential ||
    credential.authMethod !== "BEARER_TOKEN" ||
    credential.isRevoked ||
    (credential.expiresAt && credential.expiresAt <= new Date()) ||
    credential.agentClient.isRevoked ||
    credential.agentClient.user.accessFrozenAt
  ) {
    return {
      response: null,
      errorStatus: 401,
      errorMessage: "Agent credential not found or expired"
    }
  }

  const agentClient = credential.agentClient
  await touchAgentClientUsage({
    agentClientId: credential.agentClientId,
    credentialId: credential.id
  })

  const permission = agentClient.permissions.find((candidate) => candidate.operationKey === input.operationKey)
  if (!permission) {
    return {
      response: null,
      errorStatus: 403,
      errorMessage: "Operation is not available for this credential"
    }
  }

  if (permission.expiresAt && permission.expiresAt <= new Date()) {
    return {
      response: null,
      errorStatus: 403,
      errorMessage: "Permission for this operation has expired"
    }
  }

  const operation = permission.operation
  if (operation.api.disabledAt || operation.disabledAt) {
    return {
      response: null,
      errorStatus: 403,
      errorMessage: "Operation is currently disabled"
    }
  }

  const connection = await prisma.userApiConnection.findUnique({
    where: {
      userId_apiSlug: {
        userId: agentClient.userId,
        apiSlug: operation.apiSlug
      }
    },
    include: {
      credential: true
    }
  })

  if (!connection) {
    return {
      response: null,
      errorStatus: 403,
      errorMessage: "Required API connection is not available"
    }
  }

  if (connection.status !== "ACTIVE" || connection.revokedAt || connection.disabledAt) {
    return {
      response: null,
      errorStatus: 403,
      errorMessage: "Required API connection is not active"
    }
  }

  const executionLocation = effectiveExecutionLocation({
    operationExecutionLocation: operation.executionLocation,
    apiDefaultExecutionLocation: operation.api.defaultExecutionLocation
  })

  const requestUrl =
    executionLocation === "IOS_DEVICE"
      ? null
      : input.requestUrl
        ? buildRequestUrlPath(input.requestUrl, input.query)
        : operation.pathPattern
          ? buildRequestUrlPath(operation.pathPattern, input.query)
          : null

  const httpMethod =
    executionLocation === "IOS_DEVICE" ? null : (input.method ?? operation.httpMethod)?.toUpperCase() ?? null

  if (executionLocation !== "IOS_DEVICE" && (!requestUrl || !httpMethod)) {
    return {
      response: null,
      errorStatus: 400,
      errorMessage: "operation_not_executable"
    }
  }

  const pendingPollIntervalMs =
    permission.approvalMode === "MANUAL"
      ? DEFAULT_MANUAL_OR_DEVICE_POLL_INTERVAL_MS
      : operation.autoPollIntervalMs ?? operation.api.defaultAutoPollIntervalMs ?? DEFAULT_AUTO_POLL_INTERVAL_MS

  const createData: Prisma.OperationRequestUncheckedCreateInput = {
    agentClientId: agentClient.id,
    userApiConnectionId: connection.id,
    operationKey: operation.key,
    httpMethod,
    requestUrl,
    ...(input.requestBody !== undefined ? { requestBody: input.requestBody as Prisma.InputJsonValue } : {}),
    result: permission.approvalMode === "MANUAL" ? "PENDING_USER_APPROVAL" : "PENDING_EXECUTION",
    resultReason:
      permission.approvalMode === "MANUAL" ? resultReason("PENDING_USER_APPROVAL") : resultReason("PENDING_EXECUTION"),
    threadId: input.threadId ?? null,
    threadType: input.threadType ?? null,
    pendingPollIntervalMs,
    apiConnectionCredentialVersionUsed: connection.credential?.credentialVersion ?? null
  }

  if (permission.approvalMode === "BLOCK") {
    createData.result = "BLOCKED"
    createData.resultReason = resultReason("BLOCKED")
  }

  const operationRequest = await prisma.operationRequest.create({
    data: createData
  })

  const status = operationRequest.result as ProxyResult
  if (!isPendingResult(status)) {
    return {
      response: toProxySubmitResponse({
        requestId: operationRequest.id,
        status,
        recommendedPollIntervalMs: operationRequest.pendingPollIntervalMs
      })
    }
  }

  const action = operation.key
  const serviceName = resolveServiceName(operation.api.name, requestUrl ?? action)

  if (permission.approvalMode === "MANUAL") {
    await createApprovalRequest({
      operationRequestId: operationRequest.id,
      userId: agentClient.userId,
      agentLabel: agentClient.label,
      operationKey: action,
      actionSummary: `${action}${input.requestBody ? " with request body" : ""}`,
      serviceName
    })

    schedulePendingRequestTimeout(operationRequest.id)

    return {
      response: toProxySubmitResponse({
        requestId: operationRequest.id,
        status: "PENDING_USER_APPROVAL",
        recommendedPollIntervalMs: operationRequest.pendingPollIntervalMs
      })
    }
  }

  if (executionLocation === "IOS_DEVICE") {
    const targetUserDeviceId = await findEligibleIOSExecutionTarget({
      userApiConnectionId: connection.id,
      userId: agentClient.userId
    })

    if (!targetUserDeviceId) {
      await prisma.operationRequest.update({
        where: { id: operationRequest.id },
        data: {
          result: "UPSTREAM_ERROR",
          resultReason: IOS_AUTO_NO_ELIGIBLE_DEVICE_REASON
        }
      })

      return {
        response: toProxySubmitResponse({
          requestId: operationRequest.id,
          status: "UPSTREAM_ERROR",
          recommendedPollIntervalMs: 0
        })
      }
    }

    await prisma.operationRequest.update({
      where: { id: operationRequest.id },
      data: {
        autoExecutionTargetUserDeviceId: targetUserDeviceId
      }
    })

    await sendAutoProxyExecutionNotification({
      userId: agentClient.userId,
      targetUserDeviceId,
      requestId: operationRequest.id,
      agentLabel: agentClient.label,
      action,
      serviceName,
      stage: "silent"
    })

    scheduleAutoExecutionFallbackNotification({
      operationRequestId: operationRequest.id,
      userId: agentClient.userId,
      targetUserDeviceId,
      agentLabel: agentClient.label,
      action,
      serviceName
    })

    schedulePendingRequestTimeout(operationRequest.id)

    return {
      response: toProxySubmitResponse({
        requestId: operationRequest.id,
        status: "PENDING_EXECUTION",
        recommendedPollIntervalMs: operationRequest.pendingPollIntervalMs
      })
    }
  }

  await sendAutoProxyInfoNotification({
    userId: agentClient.userId,
    requestId: operationRequest.id,
    agentLabel: agentClient.label,
    action,
    serviceName
  })

  triggerOperationRequestExecution(operationRequest.id)

  return {
    response: toProxySubmitResponse({
      requestId: operationRequest.id,
      status: "PENDING_EXECUTION",
      recommendedPollIntervalMs: operationRequest.pendingPollIntervalMs
    })
  }
}

async function executeOperationRequestById(operationRequestId: string): Promise<void> {
  const operationRequest = await prisma.operationRequest.findUnique({
    where: { id: operationRequestId },
    include: {
      operation: {
        include: {
          api: true
        }
      },
      userApiConnection: {
        include: {
          credential: true
        }
      },
      approvalRequest: true
    }
  })

  if (!operationRequest || operationRequest.result !== "PENDING_EXECUTION" || !operationRequest.operation) {
    return
  }

  const permission = await prisma.agentPermission.findUnique({
    where: {
      agentClientId_operationKey: {
        agentClientId: operationRequest.agentClientId,
        operationKey: operationRequest.operationKey!
      }
    }
  })

  if (!permission) {
    await prisma.operationRequest.update({
      where: { id: operationRequest.id },
      data: {
        result: "NO_PERMISSION",
        resultReason: "Permission grant no longer exists for this operation"
      }
    })
    return
  }

  if (permission.expiresAt && permission.expiresAt <= new Date()) {
    await prisma.operationRequest.update({
      where: { id: operationRequest.id },
      data: {
        result: "EXPIRED",
        resultReason: "Permission for this operation has expired"
      }
    })
    return
  }

  if (permission.approvalMode === "BLOCK") {
    await prisma.operationRequest.update({
      where: { id: operationRequest.id },
      data: {
        result: "BLOCKED",
        resultReason: "Permission mode is BLOCK for this operation"
      }
    })
    return
  }

  if (permission.approvalMode === "MANUAL" && operationRequest.approvalRequest?.status !== "APPROVED") {
    return
  }

  const executionLocation = effectiveExecutionLocation({
    operationExecutionLocation: operationRequest.operation.executionLocation,
    apiDefaultExecutionLocation: operationRequest.operation.api.defaultExecutionLocation
  })

  if (executionLocation === "IOS_DEVICE") {
    return
  }

  const requestUrl = operationRequest.requestUrl
  const method = (operationRequest.httpMethod ?? operationRequest.operation.httpMethod)?.toUpperCase() ?? null
  if (!requestUrl || !method) {
    await prisma.operationRequest.update({
      where: { id: operationRequest.id },
      data: {
        result: "UPSTREAM_ERROR",
        resultReason: "operation_not_executable"
      }
    })
    return
  }

  const startedAt = Date.now()
  const url = new URL(requestUrl, operationRequest.operation.api.baseUrl)
  const httpMethod = method
  const requestBody = (operationRequest.requestBody as Record<string, unknown> | null) ?? null
  const apiName = operationRequest.operation.api.name
  const apiSlug = operationRequest.operation.apiSlug
  const authExpiredReason = buildUpstreamAuthExpiredReason(apiName)
  const credential = operationRequest.userApiConnection.credential

  if (!credential) {
    await prisma.operationRequest.update({
      where: { id: operationRequest.id },
      data: {
        result: "UPSTREAM_AUTH_EXPIRED",
        resultReason: authExpiredReason,
        responseBody: buildUpstreamAuthExpiredBody(apiSlug, authExpiredReason)
      }
    })
    return
  }

  if (credential.status === "NEEDS_REAUTH") {
    await setCredentialNeedsReauth({
      userApiConnectionId: operationRequest.userApiConnectionId,
      existingNeedsReauthSince: credential.needsReauthSince
    })

    await prisma.operationRequest.update({
      where: { id: operationRequest.id },
      data: {
        result: "UPSTREAM_AUTH_EXPIRED",
        resultReason: authExpiredReason,
        responseBody: buildUpstreamAuthExpiredBody(apiSlug, authExpiredReason)
      }
    })
    return
  }

  if (credential.credentialType !== "OAUTH2") {
    await prisma.operationRequest.update({
      where: { id: operationRequest.id },
      data: {
        result: "UPSTREAM_AUTH_EXPIRED",
        resultReason: authExpiredReason,
        responseBody: buildUpstreamAuthExpiredBody(apiSlug, authExpiredReason)
      }
    })
    return
  }

  const authConnection = {
    id: operationRequest.userApiConnection.id,
    status: operationRequest.userApiConnection.status,
    scopes: operationRequest.userApiConnection.scopes,
    credential: {
      credentialType: credential.credentialType,
      encryptedAccessToken: credential.encryptedAccessToken,
      accessTokenIv: credential.accessTokenIv,
      accessTokenExpiresAt: credential.accessTokenExpiresAt,
      encryptedRefreshToken: credential.encryptedRefreshToken,
      refreshTokenIv: credential.refreshTokenIv,
      refreshFailCount: credential.refreshFailCount,
      needsReauthSince: credential.needsReauthSince
    }
  } as const

  const validToken = await googleAuthManager.getValidAccessToken(authConnection, operationRequest.operation.api)
  if (!validToken.connectionIsUsable) {
    await setCredentialNeedsReauth({
      userApiConnectionId: operationRequest.userApiConnectionId,
      existingNeedsReauthSince: credential.needsReauthSince
    })

    await prisma.operationRequest.update({
      where: { id: operationRequest.id },
      data: {
        result: "UPSTREAM_AUTH_EXPIRED",
        resultReason: authExpiredReason,
        responseBody: buildUpstreamAuthExpiredBody(apiSlug, authExpiredReason)
      }
    })
    return
  }

  async function executeWithAccessToken(accessToken: string): Promise<Response> {
    return await fetch(url, {
      method: httpMethod,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        ...(requestBody ? { "Content-Type": "application/json" } : {})
      },
      ...(requestBody ? { body: JSON.stringify(requestBody) } : {})
    })
  }

  try {
    let response = await executeWithAccessToken(validToken.accessToken)

    if (response.status === 401) {
      const refreshed = await googleAuthManager.refreshAndGetAccessToken(authConnection, operationRequest.operation.api)
      if (!refreshed.connectionIsUsable) {
        await setCredentialNeedsReauth({
          userApiConnectionId: operationRequest.userApiConnectionId,
          existingNeedsReauthSince: credential.needsReauthSince
        })

        await prisma.operationRequest.update({
          where: { id: operationRequest.id },
          data: {
            result: "UPSTREAM_AUTH_EXPIRED",
            resultReason: authExpiredReason,
            responseBody: buildUpstreamAuthExpiredBody(apiSlug, authExpiredReason),
            durationMs: Math.max(Date.now() - startedAt, 0)
          }
        })
        return
      }

      response = await executeWithAccessToken(refreshed.accessToken)
    }

    const rawText = await response.text()
    const responseBody = parseResponseBody(response.headers.get("content-type"), rawText)
    const durationMs = Math.max(Date.now() - startedAt, 0)
    const updateData: Prisma.OperationRequestUncheckedUpdateInput = {
      result: response.ok ? "SUCCESS" : "UPSTREAM_ERROR",
      resultReason: response.ok ? resultReason("SUCCESS") : resultReason("UPSTREAM_ERROR", response.status),
      durationMs
    }

    if (responseBody === null) {
      updateData.responseBody = Prisma.JsonNull
    } else {
      updateData.responseBody = responseBody as Prisma.InputJsonValue
    }

    await prisma.operationRequest.update({
      where: { id: operationRequest.id },
      data: updateData
    })
  } catch {
    await prisma.operationRequest.update({
      where: { id: operationRequest.id },
      data: {
        result: "UPSTREAM_ERROR",
        resultReason: resultReason("UPSTREAM_ERROR"),
        durationMs: Math.max(Date.now() - startedAt, 0)
      }
    })
  }
}

export function triggerOperationRequestExecution(operationRequestId: string) {
  void executeOperationRequestById(operationRequestId)
}

export async function getOperationRequestResult(
  agentOpaqueToken: string,
  requestId: string
): Promise<{ response: ProxyResultPollResponse | null; unauthorized: boolean }> {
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
      response: null,
      unauthorized: true
    }
  }

  const request = await prisma.operationRequest.findUnique({
    where: { id: requestId }
  })

  if (!request || request.agentClientId !== credential.agentClientId) {
    return {
      response: null,
      unauthorized: false
    }
  }

  const status = request.result as ProxyResult
  if (isPendingResult(status)) {
    return {
      response: toProxyPollResponse({
        status,
        pendingPollIntervalMs: request.pendingPollIntervalMs
      }),
      unauthorized: false
    }
  }

  return {
    response: toProxyPollResponse({
      status,
      pendingPollIntervalMs: request.pendingPollIntervalMs,
      result: {
        requestUrl: request.requestUrl,
        responseBody: (request.responseBody as Record<string, unknown> | null) ?? null,
        resultReason: request.resultReason ?? resultReason(status)
      }
    }),
    unauthorized: false
  }
}

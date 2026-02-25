import type { ApprovalMode } from "./api.js"

export interface ProxyRequest {
  endpoint: string
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE"
  body?: Record<string, unknown>
  query?: Record<string, string | number | boolean>
  threadId?: string
  threadType?: "conversation" | "agent" | string
}

export type ProxyResult =
  | "PENDING_USER_APPROVAL"
  | "PENDING_EXECUTION"
  | "SUCCESS"
  | "USER_DECLINED"
  | "NO_PERMISSION"
  | "BLOCKED"
  | "RATE_LIMITED"
  | "EXPIRED"
  | "UPSTREAM_ERROR"
  | "TIMEOUT"

export type ProxyCompletionState = "NOT_COMPLETED" | "SUCCEEDED" | "FAILED"

export interface ProxyResponse {
  requestUrl: string
  requestBody?: Record<string, unknown>
  responseBody: Record<string, unknown> | null
  result: ProxyResult
  resultReason: string
  userContext?: string
}

export interface ProxySubmitResponse {
  requestId: string
  status: ProxyResult
  completionState: ProxyCompletionState
  pollTimeoutMs: number
  recommendedPollIntervalMs: number
}

export interface ProxyResultEnvelope {
  requestUrl: string
  requestBody?: Record<string, unknown>
  responseBody: Record<string, unknown> | null
  resultReason: string
  userContext?: string
}

export interface ProxyResultPollResponse {
  status: ProxyResult
  completionState: ProxyCompletionState
  pollAgainAfterMs: number
  result?: ProxyResultEnvelope
}

export interface AgentPermissionsResponse {
  agentLabel: string
  platform: string
  tokenExpiresAt: string | null
  permissions: {
    apiName: string
    apiSlug: string
    endpointSlug: string
    endpointContractKey?: string
    endpointDescription: string | null
    httpMethod: string | null
    method?: string | null
    approvalMode: ApprovalMode
    permissionExpiresAt: string | null
    requestBodySchemaId?: string | null
    querySchemaId?: string | null
    responseSchemaId?: string
  }[]
}

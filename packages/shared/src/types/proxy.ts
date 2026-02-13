import type { ApprovalMode } from "./api.js"

export interface ProxyRequest {
  endpoint: string
  method?: "GET" | "POST" | "PUT" | "DELETE"
  body?: Record<string, unknown>
  query?: Record<string, string | number | boolean>
  threadId?: string
  threadType?: "conversation" | "agent" | string
}

export type ProxyResult =
  | "SUCCESS"
  | "USER_DECLINED"
  | "NO_PERMISSION"
  | "BLOCKED"
  | "EXPIRED"
  | "UPSTREAM_ERROR"
  | "TIMEOUT"

export interface ProxyResponse {
  requestUrl: string
  requestBody?: Record<string, unknown>
  responseBody: Record<string, unknown> | null
  result: ProxyResult
  resultReason: string
  userContext?: string
}

export interface AgentPermissionsResponse {
  agentLabel: string
  platform: string | null
  tokenExpiresAt: string | null
  permissions: {
    apiName: string
    apiSlug: string
    endpointSlug: string
    endpointDescription: string | null
    method: string
    approvalMode: ApprovalMode
    permissionExpiresAt: string | null
  }[]
}

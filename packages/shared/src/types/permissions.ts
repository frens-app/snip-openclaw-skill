import type { ApprovalMode } from "./api.js"

export interface PermissionGrantInput {
  operationKey: string
  approvalMode: ApprovalMode
  expiresAt?: string | null
}

export interface TokenPermissionSummary {
  id: string
  operationKey: string
  operationSlug: string
  displayName?: string | null
  operationDescription?: string | null
  apiSlug: string
  apiName?: string | null
  httpMethod: string | null
  pathPattern?: string | null
  method?: string | null
  approvalMode: ApprovalMode
  expiresAt: string | null
}

import { z } from "zod"

export const HTTP_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const
export const HttpMethodSchema = z.enum(HTTP_METHODS)
export type HttpMethod = z.infer<typeof HttpMethodSchema>

export const API_ENDPOINT_OPERATION_TYPES = ["READ", "WRITE", "UPDATE", "DELETE"] as const
export const ApiOperationTypeSchema = z.enum(API_ENDPOINT_OPERATION_TYPES)
export type ApiOperationType = z.infer<typeof ApiOperationTypeSchema>

export const APPROVAL_MODES = ["AUTO", "MANUAL", "BLOCK"] as const
export const ApprovalModeSchema = z.enum(APPROVAL_MODES)
export type ApprovalMode = z.infer<typeof ApprovalModeSchema>

export const API_EXECUTION_LOCATIONS = ["SERVER_PROVIDER", "IOS_DEVICE"] as const
export const ApiExecutionLocationSchema = z.enum(API_EXECUTION_LOCATIONS)
export type ApiExecutionLocation = z.infer<typeof ApiExecutionLocationSchema>

export const API_AUTHORITY_MODES = ["OAUTH2", "DEVICE_PERMISSION"] as const
export const ApiAuthorityModeSchema = z.enum(API_AUTHORITY_MODES)
export type ApiAuthorityMode = z.infer<typeof ApiAuthorityModeSchema>

export const PROXY_RESULTS = [
  "PENDING_USER_APPROVAL",
  "PENDING_EXECUTION",
  "SUCCESS",
  "USER_DECLINED",
  "NO_PERMISSION",
  "BLOCKED",
  "RATE_LIMITED",
  "EXPIRED",
  "UNSUPPORTED_OPERATION",
  "UPSTREAM_ERROR",
  "UPSTREAM_AUTH_EXPIRED",
  "TIMEOUT"
] as const
export const ProxyResultSchema = z.enum(PROXY_RESULTS)
export type ProxyResult = z.infer<typeof ProxyResultSchema>

export const ReminderPrioritySchema = z.enum(["NONE", "LOW", "MEDIUM", "HIGH", "UNKNOWN"])
export type ReminderPriority = z.infer<typeof ReminderPrioritySchema>

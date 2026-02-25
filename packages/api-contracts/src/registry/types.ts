import type { ZodTypeAny } from "zod"
import type {
  ApiAuthorityMode,
  ApiOperationType,
  ApiExecutionLocation,
  ApprovalMode,
  HttpMethod,
} from "../common/enums.js"

export type OperationArgLocation = "path" | "query" | "body"

export type OperationArgBinding = {
  in: OperationArgLocation
  targetKey: string
}

export type EndpointContractMetadata = {
  key: string
  apiSlug: string
  apiName: string
  operationSlug: string
  displayName?: string
  httpMethod: HttpMethod
  pathPattern: string
  description: string
  operationType: ApiOperationType
  defaultApprovalMode: ApprovalMode
  validApprovalModes: readonly ApprovalMode[]
  autoPollIntervalMs?: number
  executionLocation: ApiExecutionLocation
  authorityMode: ApiAuthorityMode
  requestBodySchemaId: string | null
  querySchemaId: string | null
  responseSchemaId: string
  pathParamsSchemaId: string | null
  operationArgsSchemaId: string
  argBindings: Record<string, OperationArgBinding>
}

export type EndpointContract = EndpointContractMetadata & {
  requestBodySchema: ZodTypeAny | null
  querySchema: ZodTypeAny | null
  responseSchema: ZodTypeAny
  pathParamsSchema: ZodTypeAny | null
  operationArgsSchema: ZodTypeAny
}

export type ProviderMetadata = {
  slug: string
  name: string
  baseUrl: string
  iconUrl: string
  defaultAutoPollIntervalMs: number
  defaultExecutionLocation: ApiExecutionLocation
  defaultAuthorityMode: ApiAuthorityMode
  oauthConfig?: Record<string, unknown>
}

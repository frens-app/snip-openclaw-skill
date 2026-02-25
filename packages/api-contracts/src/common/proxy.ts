import { z } from "zod"
import { HttpMethodSchema, ProxyResultSchema } from "./enums.js"
import { NonEmptyStringSchema, QuerySchema } from "./scalars.js"

export const ProxySubmitRequestV2Schema = z
  .object({
    endpoint: NonEmptyStringSchema.regex(/^\/\S+$/, "endpoint must be a concrete API path starting with '/'").describe(
      "Concrete API path to execute through Snip. Must start with '/' and must not be an endpoint key alias (api-slug:endpoint-slug)."
    ),
    method: HttpMethodSchema,
    query: QuerySchema.optional(),
    body: z.record(z.unknown()).optional(),
    threadId: NonEmptyStringSchema.optional(),
    threadType: NonEmptyStringSchema.optional()
  })
  // ChatGPT Actions occasionally emits request-body fields at top level
  // instead of nesting them in `body`. We allow passthrough here and
  // normalize those fields in endpointContracts validation.
  .passthrough()

export type ProxySubmitRequestV2 = z.infer<typeof ProxySubmitRequestV2Schema>

export const ProxySubmitResponseV2Schema = z
  .object({
    requestId: NonEmptyStringSchema,
    status: ProxyResultSchema,
    completionState: z.enum(["NOT_COMPLETED", "SUCCEEDED", "FAILED"]),
    pollTimeoutMs: z.number().int().nonnegative(),
    recommendedPollIntervalMs: z.number().int().nonnegative()
  })
  .strict()

export const ProxyResultEnvelopeV2Schema = z
  .object({
    requestUrl: NonEmptyStringSchema.nullable(),
    requestBody: z.record(z.unknown()).optional(),
    responseBody: z.record(z.unknown()).nullable(),
    resultReason: NonEmptyStringSchema,
    userContext: z.string().nullable().optional()
  })
  .passthrough()

export const ProxyPollResponseV2Schema = z
  .object({
    status: ProxyResultSchema,
    completionState: z.enum(["NOT_COMPLETED", "SUCCEEDED", "FAILED"]),
    pollAgainAfterMs: z.number().int().nonnegative(),
    result: ProxyResultEnvelopeV2Schema.optional()
  })
  .strict()

export type ProxyPollResponseV2 = z.infer<typeof ProxyPollResponseV2Schema>

export const AgentPermissionsResponseV2Schema = z
  .object({
    agentLabel: NonEmptyStringSchema,
    platform: NonEmptyStringSchema,
    tokenExpiresAt: z.string().nullable(),
    permissions: z
      .array(
        z
          .object({
            apiName: NonEmptyStringSchema,
            apiSlug: NonEmptyStringSchema,
            operationKey: NonEmptyStringSchema,
            operationSlug: NonEmptyStringSchema,
            displayName: z.string().nullable().optional(),
            operationDescription: z.string().nullable(),
            httpMethod: z.string().nullable(),
            pathPattern: z.string().nullable().optional(),
            method: z.string().nullable().optional(),
            approvalMode: z.string(),
            permissionExpiresAt: z.string().nullable(),
            requestBodySchemaId: z.string().nullable(),
            querySchemaId: z.string().nullable(),
            responseSchemaId: z.string()
          })
          .strict()
      )
      .default([])
  })
  .strict()

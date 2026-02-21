import type { ZodError, ZodIssue, ZodTypeAny } from "zod"
import { ProxySubmitRequestV2Schema, type ProxySubmitRequestV2 } from "../common/proxy.js"
import { eventsDeleteContract } from "../providers/google/calendar/endpoints/events.delete.js"
import { eventsGetContract } from "../providers/google/calendar/endpoints/events.get.js"
import { eventsInsertContract } from "../providers/google/calendar/endpoints/events.insert.js"
import { eventsListContract } from "../providers/google/calendar/endpoints/events.list.js"
import { eventsUpdateContract } from "../providers/google/calendar/endpoints/events.update.js"
import { messagesGetContract } from "../providers/google/gmail/endpoints/messages.get.js"
import { messagesListContract } from "../providers/google/gmail/endpoints/messages.list.js"
import { messagesSendContract } from "../providers/google/gmail/endpoints/messages.send.js"
import { messagesTrashContract } from "../providers/google/gmail/endpoints/messages.trash.js"
import { reminderListsListContract } from "../providers/apple/reminders/endpoints/lists.list.js"
import { remindersCompleteContract } from "../providers/apple/reminders/endpoints/reminders.complete.js"
import { remindersCreateContract } from "../providers/apple/reminders/endpoints/reminders.create.js"
import { remindersDeleteContract } from "../providers/apple/reminders/endpoints/reminders.delete.js"
import { remindersGetContract } from "../providers/apple/reminders/endpoints/reminders.get.js"
import { remindersListContract } from "../providers/apple/reminders/endpoints/reminders.list.js"
import { remindersUpdateContract } from "../providers/apple/reminders/endpoints/reminders.update.js"
import type { EndpointContract } from "./types.js"

export const ENDPOINT_CONTRACTS: EndpointContract[] = [
  messagesListContract,
  messagesGetContract,
  messagesSendContract,
  messagesTrashContract,
  eventsListContract,
  eventsGetContract,
  eventsInsertContract,
  eventsUpdateContract,
  eventsDeleteContract,
  reminderListsListContract,
  remindersListContract,
  remindersGetContract,
  remindersCreateContract,
  remindersUpdateContract,
  remindersCompleteContract,
  remindersDeleteContract,
]

export const ENDPOINT_CONTRACTS_BY_KEY = new Map(ENDPOINT_CONTRACTS.map((contract) => [contract.key, contract]))

function normalizePath(path: string): string {
  let pathOnly = path

  try {
    // Accept either raw paths (`/calendar/...`) or full/relative URLs with query.
    // Contract matching always operates on normalized pathname only.
    const parsed = new URL(path, "https://snip.local")
    pathOnly = parsed.pathname
  } catch {
    pathOnly = path.split("?")[0]?.split("#")[0] ?? path
  }

  if (!pathOnly.startsWith("/")) {
    return `/${pathOnly}`
  }
  return pathOnly.length > 1 ? pathOnly.replace(/\/+$/, "") : pathOnly
}

function parseEndpointQuery(endpoint: string): Record<string, string> {
  try {
    // If endpoint is sent with inline query (`/path?x=1`), extract it so
    // validation can merge it with explicit `query` object input.
    const parsed = new URL(endpoint, "https://snip.local")
    const query: Record<string, string> = {}
    for (const [key, value] of parsed.searchParams.entries()) {
      query[key] = value
    }
    return query
  } catch {
    return {}
  }
}

function patternToRegex(pathPattern: string): RegExp {
  const escaped = normalizePath(pathPattern)
    .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    .replace(/\\\{[^/]+\\\}/g, "[^/]+")

  return new RegExp(`^${escaped}$`)
}

export function matchesContractPath(pathPattern: string, requestPath: string): boolean {
  return patternToRegex(pathPattern).test(normalizePath(requestPath))
}

function extractPathParams(pathPattern: string, requestPath: string): Record<string, string> | null {
  const normalizedPattern = normalizePath(pathPattern)
  const normalizedPath = normalizePath(requestPath)

  const patternSegments = normalizedPattern.split("/").filter(Boolean)
  const pathSegments = normalizedPath.split("/").filter(Boolean)

  if (patternSegments.length !== pathSegments.length) {
    return null
  }

  const params: Record<string, string> = {}

  for (let index = 0; index < patternSegments.length; index += 1) {
    const patternSegment = patternSegments[index]
    const pathSegment = pathSegments[index]
    if (!patternSegment || !pathSegment) {
      return null
    }

    const isParam = patternSegment.startsWith("{") && patternSegment.endsWith("}")
    if (isParam) {
      const key = patternSegment.slice(1, -1)
      params[key] = pathSegment
      continue
    }

    if (patternSegment !== pathSegment) {
      return null
    }
  }

  return params
}

export function resolveEndpointContractByRequest(method: string, requestPath: string): EndpointContract | null {
  const normalizedMethod = method.toUpperCase()
  const normalizedPath = normalizePath(requestPath)

  for (const contract of ENDPOINT_CONTRACTS) {
    if (contract.httpMethod !== normalizedMethod) {
      continue
    }

    if (matchesContractPath(contract.pathPattern, normalizedPath)) {
      return contract
    }
  }

  return null
}

export type ValidationErrorDetail = {
  path: string
  expected: string
  received: string
  message: string
}

function zodIssuesToDetails(error: ZodError): ValidationErrorDetail[] {
  return error.issues.map(toValidationErrorDetail)
}

function toValidationErrorDetail(issue: ZodIssue): ValidationErrorDetail {
  const issueWithExpected = issue as ZodIssue & {
    expected?: unknown
    received?: unknown
  }

  return {
    path: issue.path.length ? issue.path.join(".") : "$",
    expected: issueWithExpected.expected ? String(issueWithExpected.expected) : issue.code,
    received: issueWithExpected.received ? String(issueWithExpected.received) : "unknown",
    message: issue.message
  }
}

function appendZodIssues(details: ValidationErrorDetail[], error: ZodError, prefix: string) {
  const issues = zodIssuesToDetails(error)
  for (const issue of issues) {
    details.push({
      ...issue,
      path: issue.path === "$" ? prefix : `${prefix}.${issue.path}`
    })
  }
}

export type ValidatedProxySubmitRequestV2 = {
  envelope: ProxySubmitRequestV2
  contract: EndpointContract
  query: Record<string, unknown> | null
  body: Record<string, unknown> | null
  pathParams: Record<string, string> | null
}

export type ProxySubmitValidationResult =
  | {
      success: true
      data: ValidatedProxySubmitRequestV2
    }
  | {
      success: false
      details: ValidationErrorDetail[]
    }

export function validateProxySubmitRequestV2(input: unknown): ProxySubmitValidationResult {
  const envelopeParse = ProxySubmitRequestV2Schema.safeParse(input)
  if (!envelopeParse.success) {
    return {
      success: false,
      details: zodIssuesToDetails(envelopeParse.error)
    }
  }

  const envelope = envelopeParse.data
  const knownEnvelopeKeys = new Set(["endpoint", "method", "query", "body", "threadId", "threadType"])
  // Compatibility bridge for tool callers that flatten body fields
  // (e.g. `{summary,start,end}`) instead of nesting them under `body`.
  const passthroughBodyFields = Object.fromEntries(
    Object.entries(envelope as Record<string, unknown>).filter(([key]) => !knownEnvelopeKeys.has(key))
  )
  const mergedBodyInput =
    envelope.body ?? (Object.keys(passthroughBodyFields).length > 0 ? passthroughBodyFields : undefined)
  const endpointPath = normalizePath(envelope.endpoint)
  const endpointQuery = parseEndpointQuery(envelope.endpoint)
  // Explicit `query` keys override inline endpoint query string keys.
  const mergedQueryInput: Record<string, unknown> = {
    ...endpointQuery,
    ...(envelope.query ?? {})
  }
  const contract = resolveEndpointContractByRequest(envelope.method, endpointPath)
  if (!contract) {
    return {
      success: false,
      details: [
        {
          path: "endpoint",
          expected: "registered endpoint contract",
          received: `${envelope.method} ${endpointPath}`,
          message: "No endpoint contract matches the provided method and endpoint"
        }
      ]
    }
  }

  const details: ValidationErrorDetail[] = []

  let query: Record<string, unknown> | null = null
  if (contract.querySchema) {
    const parsedQuery = contract.querySchema.safeParse(mergedQueryInput)
    if (!parsedQuery.success) {
      appendZodIssues(details, parsedQuery.error, "query")
    } else {
      query = parsedQuery.data as Record<string, unknown>
    }
  } else if (Object.keys(mergedQueryInput).length > 0) {
    details.push({
      path: "query",
      expected: "no query parameters",
      received: "object",
      message: "This endpoint does not accept query parameters"
    })
  }

  let body: Record<string, unknown> | null = null
  if (contract.requestBodySchema) {
    const parsedBody = contract.requestBodySchema.safeParse(mergedBodyInput ?? {})
    if (!parsedBody.success) {
      appendZodIssues(details, parsedBody.error, "body")
    } else {
      body = parsedBody.data as Record<string, unknown>
    }
  } else if (mergedBodyInput && Object.keys(mergedBodyInput).length > 0) {
    details.push({
      path: "body",
      expected: "no request body",
      received: "object",
      message: "This endpoint does not accept a request body"
    })
  }

  const extractedPathParams = extractPathParams(contract.pathPattern, envelope.endpoint)
  if (contract.pathParamsSchema) {
    const parsedPath = contract.pathParamsSchema.safeParse(extractedPathParams ?? {})
    if (!parsedPath.success) {
      appendZodIssues(details, parsedPath.error, "path")
    }
  }

  if (details.length > 0) {
    return {
      success: false,
      details
    }
  }

  return {
    success: true,
    data: {
      envelope: {
        ...envelope,
        endpoint: endpointPath
      },
      contract,
      query,
      body,
      pathParams: extractedPathParams
    }
  }
}

export function listContractSchemas(): Array<{ schemaId: string; schema: ZodTypeAny }> {
  const schemas: Array<{ schemaId: string; schema: ZodTypeAny }> = []

  for (const contract of ENDPOINT_CONTRACTS) {
    schemas.push({ schemaId: contract.operationArgsSchemaId, schema: contract.operationArgsSchema })

    if (contract.querySchemaId && contract.querySchema) {
      schemas.push({ schemaId: contract.querySchemaId, schema: contract.querySchema })
    }

    if (contract.requestBodySchemaId && contract.requestBodySchema) {
      schemas.push({ schemaId: contract.requestBodySchemaId, schema: contract.requestBodySchema })
    }

    if (contract.pathParamsSchemaId && contract.pathParamsSchema) {
      schemas.push({ schemaId: contract.pathParamsSchemaId, schema: contract.pathParamsSchema })
    }

    schemas.push({ schemaId: contract.responseSchemaId, schema: contract.responseSchema })
  }

  return schemas
}

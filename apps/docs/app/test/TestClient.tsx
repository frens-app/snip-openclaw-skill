"use client"

import { useEffect, useMemo, useState } from "react"

type JsonSchema = {
  type?: string
  format?: string
  enum?: string[]
  nullable?: boolean
  default?: unknown
  properties?: Record<string, JsonSchema>
  required?: string[]
  items?: JsonSchema
  minimum?: number
  maximum?: number
  minLength?: number
  maxLength?: number
  additionalProperties?: boolean
}

type OpenApiV2Doc = {
  components?: {
    schemas?: Record<string, JsonSchema>
  }
}

type ProxySubmitResponse = {
  requestId: string
  status: string
  pollTimeoutSeconds: number
  recommendedPollIntervalSeconds: number
}

type ProxyResultEnvelope = {
  requestUrl: string
  requestBody?: Record<string, unknown>
  responseBody: Record<string, unknown> | null
  resultReason: string
  userContext?: string
}

type ProxyPollResponse = {
  status: string
  pollAgainAfterSeconds: number
  result?: ProxyResultEnvelope
}

type LlmDocsV2 = {
  apiBaseUrl: string
  supportedApis: {
    apiName: string
    apiSlug: string
    endpoints: {
      endpointSlug: string
      httpMethod: string
      pathPattern: string
      description: string
      requestBodySchemaId: string | null
      querySchemaId: string | null
      pathParamsSchemaId: string | null
      responseSchemaId: string
    }[]
  }[]
}

type EndpointOption = {
  apiName: string
  apiSlug: string
  endpointKey: string
  endpointSlug: string
  method: string
  pathPattern: string
  description: string
  requestBodySchemaId: string | null
  querySchemaId: string | null
  pathParamsSchemaId: string | null
  responseSchemaId: string
}

function endpointKeyForOption(input: {
  apiSlug: string
  endpointSlug: string
  method: string
  pathPattern: string
}): string {
  return `${input.apiSlug}:${input.endpointSlug}:${input.method}:${input.pathPattern}`
}

type FieldDefinition = {
  name: string
  required: boolean
  schema: JsonSchema
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function toOpenApiComponentName(schemaId: string): string {
  return schemaId.replace(/[^a-zA-Z0-9]/g, "_")
}

function extractFields(schema: JsonSchema | null): FieldDefinition[] {
  if (!schema || schema.type !== "object" || !schema.properties) {
    return []
  }

  const required = new Set(schema.required ?? [])

  return Object.entries(schema.properties).map(([name, propertySchema]) => ({
    name,
    required: required.has(name),
    schema: propertySchema ?? {}
  }))
}

function parseInputValue(rawValue: string, schema: JsonSchema): unknown {
  const value = rawValue.trim()

  if (schema.nullable && value.toLowerCase() === "null") {
    return null
  }

  if (schema.enum?.length) {
    if (!schema.enum.includes(rawValue)) {
      throw new Error(`must be one of: ${schema.enum.join(", ")}`)
    }
    return rawValue
  }

  if (schema.type === "boolean") {
    if (value === "true") {
      return true
    }
    if (value === "false") {
      return false
    }
    throw new Error("must be true or false")
  }

  if (schema.type === "integer" || schema.type === "number") {
    const parsed = Number(value)
    if (Number.isNaN(parsed)) {
      throw new Error("must be a number")
    }
    return schema.type === "integer" ? Math.trunc(parsed) : parsed
  }

  if (schema.type === "array") {
    try {
      const parsed = JSON.parse(rawValue) as unknown
      if (!Array.isArray(parsed)) {
        throw new Error()
      }
      return parsed
    } catch {
      throw new Error("must be a JSON array")
    }
  }

  if (schema.type === "object") {
    try {
      const parsed = JSON.parse(rawValue) as unknown
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error()
      }
      return parsed
    } catch {
      throw new Error("must be a JSON object")
    }
  }

  return rawValue
}

function schemaHint(field: FieldDefinition): string {
  const details: string[] = []

  if (field.required) {
    details.push("required")
  }

  if (field.schema.type) {
    details.push(field.schema.type)
  }

  if (field.schema.format) {
    details.push(field.schema.format)
  }

  if (typeof field.schema.minimum === "number") {
    details.push(`min ${field.schema.minimum}`)
  }

  if (typeof field.schema.maximum === "number") {
    details.push(`max ${field.schema.maximum}`)
  }

  if (field.schema.enum?.length) {
    details.push(`enum: ${field.schema.enum.join(", ")}`)
  }

  if (field.schema.nullable) {
    details.push("nullable (use null)")
  }

  if (field.schema.default !== undefined) {
    details.push(`default: ${JSON.stringify(field.schema.default)}`)
  }

  return details.join(" · ")
}

function stringDefaultValue(schema: JsonSchema): string | null {
  if (typeof schema.default === "string") {
    return schema.default
  }
  if (typeof schema.default === "number" || typeof schema.default === "boolean") {
    return String(schema.default)
  }
  return null
}

function buildObjectFromFields(
  fields: FieldDefinition[],
  values: Record<string, string>,
  sectionName: string
): { value: Record<string, unknown> | null; errors: string[] } {
  const result: Record<string, unknown> = {}
  const errors: string[] = []

  for (const field of fields) {
    const raw = values[field.name] ?? ""
    const hasValue = raw.trim().length > 0

    if (!hasValue) {
      if (field.schema.default !== undefined) {
        result[field.name] = field.schema.default
      }

      if (field.required) {
        errors.push(`${sectionName}.${field.name} is required`)
      }
      continue
    }

    try {
      result[field.name] = parseInputValue(raw, field.schema)
    } catch (error) {
      const message = error instanceof Error ? error.message : "invalid value"
      errors.push(`${sectionName}.${field.name} ${message}`)
    }
  }

  return {
    value: Object.keys(result).length ? result : null,
    errors
  }
}

function fillPathPattern(pathPattern: string, pathValues: Record<string, string>): string {
  return pathPattern.replace(/\{([^}]+)\}/g, (_, key: string) => {
    const value = (pathValues[key] ?? "").trim()
    return encodeURIComponent(value)
  })
}

function pathParamsFromPattern(pathPattern: string): string[] {
  const matches = pathPattern.match(/\{([^}]+)\}/g) ?? []
  return matches.map((item) => item.slice(1, -1))
}

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url, { cache: "no-store" })
  if (!response.ok) {
    throw new Error(`Failed to load ${url} (${response.status})`)
  }
  return (await response.json()) as T
}

export function TestClient() {
  const [token, setToken] = useState("")
  const [loadingCatalog, setLoadingCatalog] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [selectedEndpointKey, setSelectedEndpointKey] = useState("")
  const [pathValues, setPathValues] = useState<Record<string, string>>({})
  const [queryValues, setQueryValues] = useState<Record<string, string>>({})
  const [bodyValues, setBodyValues] = useState<Record<string, string>>({})
  const [pollStatus, setPollStatus] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [response, setResponse] = useState<Record<string, unknown> | null>(null)
  const [catalog, setCatalog] = useState<EndpointOption[]>([])
  const [schemaMap, setSchemaMap] = useState<Record<string, JsonSchema>>({})
  const [apiBaseUrl, setApiBaseUrl] = useState(process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:3001")

  useEffect(() => {
    async function load() {
      setLoadingCatalog(true)
      setError(null)

      try {
        const baseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:3001"
        setApiBaseUrl(baseUrl)

        const [docs, openApi] = await Promise.all([
          fetchJson<LlmDocsV2>(`${baseUrl}/public/llm-docs/v2`),
          fetchJson<OpenApiV2Doc>(`${baseUrl}/public/openapi/v2.json`)
        ])

        const endpoints = docs.supportedApis
          .flatMap((api) =>
            api.endpoints.map((endpoint) => ({
              apiName: api.apiName,
              apiSlug: api.apiSlug,
              endpointKey: endpointKeyForOption({
                apiSlug: api.apiSlug,
                endpointSlug: endpoint.endpointSlug,
                method: endpoint.httpMethod,
                pathPattern: endpoint.pathPattern
              }),
              endpointSlug: endpoint.endpointSlug,
              method: endpoint.httpMethod,
              pathPattern: endpoint.pathPattern,
              description: endpoint.description,
              requestBodySchemaId: endpoint.requestBodySchemaId,
              querySchemaId: endpoint.querySchemaId,
              pathParamsSchemaId: endpoint.pathParamsSchemaId,
              responseSchemaId: endpoint.responseSchemaId
            }))
          )
          .sort((a, b) =>
            `${a.apiName}:${a.method}:${a.pathPattern}`.localeCompare(`${b.apiName}:${b.method}:${b.pathPattern}`)
          )

        setCatalog(endpoints)
        setSchemaMap(openApi.components?.schemas ?? {})

        const firstEndpoint = endpoints[0]
        if (firstEndpoint) {
          setSelectedEndpointKey(firstEndpoint.endpointKey)
        }
      } catch (loadError) {
        setError(loadError instanceof Error ? loadError.message : "Failed to load endpoint catalog")
      } finally {
        setLoadingCatalog(false)
      }
    }

    void load()
  }, [])

  const selectedEndpoint = useMemo(
    () => catalog.find((endpoint) => endpoint.endpointKey === selectedEndpointKey) ?? null,
    [catalog, selectedEndpointKey]
  )

  const pathSchema = useMemo(() => {
    if (!selectedEndpoint?.pathParamsSchemaId) {
      return null
    }
    return schemaMap[toOpenApiComponentName(selectedEndpoint.pathParamsSchemaId)] ?? null
  }, [schemaMap, selectedEndpoint])

  const querySchema = useMemo(() => {
    if (!selectedEndpoint?.querySchemaId) {
      return null
    }
    return schemaMap[toOpenApiComponentName(selectedEndpoint.querySchemaId)] ?? null
  }, [schemaMap, selectedEndpoint])

  const bodySchema = useMemo(() => {
    if (!selectedEndpoint?.requestBodySchemaId) {
      return null
    }
    return schemaMap[toOpenApiComponentName(selectedEndpoint.requestBodySchemaId)] ?? null
  }, [schemaMap, selectedEndpoint])

  const pathFields = useMemo(() => {
    const fieldsFromSchema = extractFields(pathSchema)
    if (fieldsFromSchema.length > 0) {
      return fieldsFromSchema
    }

    const params = selectedEndpoint ? pathParamsFromPattern(selectedEndpoint.pathPattern) : []
    return params.map((name) => ({
      name,
      required: true,
      schema: { type: "string" }
    }))
  }, [pathSchema, selectedEndpoint])

  const queryFields = useMemo(() => extractFields(querySchema), [querySchema])
  const bodyFields = useMemo(() => extractFields(bodySchema), [bodySchema])

  const groupedEndpoints = useMemo(() => {
    const groups = new Map<string, EndpointOption[]>()

    for (const endpoint of catalog) {
      const list = groups.get(endpoint.apiName) ?? []
      list.push(endpoint)
      groups.set(endpoint.apiName, list)
    }

    return Array.from(groups.entries())
  }, [catalog])

  function resetFieldState() {
    setPathValues({})
    setQueryValues({})
    setBodyValues({})
  }

  async function sendProxyRequest(payload: Record<string, unknown>, bearerToken: string) {
    const submitRes = await fetch(`${apiBaseUrl}/v2/proxy-requests`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${bearerToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload)
    })

    const submitData = (await submitRes.json()) as ProxySubmitResponse | { message?: string; code?: string; details?: unknown }
    if (!submitRes.ok || !("requestId" in submitData)) {
      if ("code" in submitData && submitData.code === "validation_error" && "details" in submitData) {
        setError(`Validation error: ${JSON.stringify(submitData.details, null, 2)}`)
        return
      }

      const message = "message" in submitData && submitData.message ? submitData.message : `Request failed (${submitRes.status})`
      setError(message)
      return
    }

    const startedAt = Date.now()
    const timeoutMs = Math.max(submitData.pollTimeoutSeconds, 1) * 1000
    const defaultPollMs = Math.max(submitData.recommendedPollIntervalSeconds, 1) * 1000

    setPollStatus(`Submitted ${submitData.requestId}. Polling...`)

    while (Date.now() - startedAt <= timeoutMs) {
      const pollRes = await fetch(`${apiBaseUrl}/v2/proxy-requests/${submitData.requestId}`, {
        headers: {
          Authorization: `Bearer ${bearerToken}`
        }
      })

      const pollData = (await pollRes.json()) as ProxyPollResponse | { message?: string }
      if (!pollRes.ok || !("status" in pollData)) {
        const message = "message" in pollData && pollData.message ? pollData.message : `Polling failed (${pollRes.status})`
        setError(message)
        return
      }

      setPollStatus(`Status: ${pollData.status}`)

      if (pollData.status !== "PENDING") {
        setResponse({
          requestId: submitData.requestId,
          ...pollData
        })
        return
      }

      const waitMs = Math.max(pollData.pollAgainAfterSeconds * 1000, defaultPollMs)
      await sleep(waitMs)
    }

    setError(`Polling timed out after ${submitData.pollTimeoutSeconds}s`)
  }

  async function submitSelectedEndpoint() {
    setError(null)
    setResponse(null)
    setPollStatus(null)

    const trimmedToken = token.trim()
    if (!trimmedToken) {
      setError("Paste an agent token first.")
      return
    }

    if (!selectedEndpoint) {
      setError("Select an endpoint first.")
      return
    }

    const pathBuild = buildObjectFromFields(pathFields, pathValues, "path")
    if (pathBuild.errors.length > 0) {
      setError(pathBuild.errors.join("\n"))
      return
    }

    const pathInput = Object.fromEntries(
      pathFields.map((field) => {
        const value = (pathValues[field.name] ?? "").trim()
        if (value.length > 0) {
          return [field.name, value]
        }

        const defaultValue = stringDefaultValue(field.schema)
        if (defaultValue !== null) {
          return [field.name, defaultValue]
        }

        return [field.name, ""]
      })
    )

    const unresolvedPathParam = pathFields.find((field) => field.required && !(pathInput[field.name] ?? "").trim())
    if (unresolvedPathParam) {
      setError(`path.${unresolvedPathParam.name} is required`)
      return
    }

    const endpointPath = fillPathPattern(selectedEndpoint.pathPattern, pathInput)

    const queryBuild = buildObjectFromFields(queryFields, queryValues, "query")
    if (queryBuild.errors.length > 0) {
      setError(queryBuild.errors.join("\n"))
      return
    }

    const bodyBuild = buildObjectFromFields(bodyFields, bodyValues, "body")
    if (bodyBuild.errors.length > 0) {
      setError(bodyBuild.errors.join("\n"))
      return
    }

    const payload: Record<string, unknown> = {
      endpoint: endpointPath,
      method: selectedEndpoint.method
    }

    if (queryBuild.value) {
      payload.query = queryBuild.value
    }

    if (bodyBuild.value) {
      payload.body = bodyBuild.value
    }

    setSubmitting(true)
    try {
      await sendProxyRequest(payload, trimmedToken)
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Unknown error")
    } finally {
      setSubmitting(false)
    }
  }

  function renderInputField(
    field: FieldDefinition,
    values: Record<string, string>,
    setValues: React.Dispatch<React.SetStateAction<Record<string, string>>>
  ) {
    const value = values[field.name] ?? ""
    const hint = schemaHint(field)

    const sharedStyle: React.CSSProperties = {
      width: "100%",
      border: "1px solid #d1d5db",
      borderRadius: 10,
      padding: 10,
      fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
    }

    const updateValue = (nextValue: string) => {
      setValues((current) => ({
        ...current,
        [field.name]: nextValue
      }))
    }

    return (
      <div key={field.name} style={{ marginBottom: 10 }}>
        <label htmlFor={`field-${field.name}`} style={{ display: "block", fontWeight: 700, marginBottom: 6 }}>
          {field.name}
        </label>
        {field.schema.enum?.length ? (
          <select
            id={`field-${field.name}`}
            value={value}
            onChange={(event) => updateValue(event.target.value)}
            style={sharedStyle}
          >
            <option value="">{field.required ? "Select value" : "(optional)"}</option>
            {field.schema.enum.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
            {field.schema.nullable ? <option value="null">null</option> : null}
          </select>
        ) : field.schema.type === "boolean" ? (
          <select
            id={`field-${field.name}`}
            value={value}
            onChange={(event) => updateValue(event.target.value)}
            style={sharedStyle}
          >
            <option value="">{field.required ? "Select value" : "(optional)"}</option>
            <option value="true">true</option>
            <option value="false">false</option>
            {field.schema.nullable ? <option value="null">null</option> : null}
          </select>
        ) : field.schema.type === "object" || field.schema.type === "array" ? (
          <textarea
            id={`field-${field.name}`}
            value={value}
            onChange={(event) => updateValue(event.target.value)}
            placeholder={field.schema.type === "array" ? "[]" : "{}"}
            rows={4}
            style={sharedStyle}
          />
        ) : (
          <input
            id={`field-${field.name}`}
            value={value}
            onChange={(event) => updateValue(event.target.value)}
            placeholder={field.schema.format === "date-time" ? "2026-02-19T10:00:00Z" : ""}
            type={field.schema.type === "integer" || field.schema.type === "number" ? "number" : "text"}
            style={sharedStyle}
          />
        )}
        {hint ? <div className="muted" style={{ marginTop: 4 }}>{hint}</div> : null}
      </div>
    )
  }

  return (
    <div className="container">
      <section className="card" style={{ marginBottom: 12 }}>
        <h1 style={{ marginTop: 0 }}>Proxy Test Builder (v2)</h1>
        <p className="muted" style={{ marginBottom: 8 }}>
          Select any registered endpoint, fill path/query/body inputs generated from the contract schemas, and execute through
          the v2 proxy.
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          style={{
            border: "1px solid #d1d5db",
            borderRadius: 10,
            padding: "8px 12px",
            background: "#fff",
            fontWeight: 600,
            cursor: "pointer"
          }}
        >
          Reload Endpoint Catalog
        </button>
      </section>

      <section className="card" style={{ marginBottom: 12 }}>
        <label htmlFor="token" style={{ display: "block", fontWeight: 700, marginBottom: 8 }}>
          Agent Token
        </label>
        <textarea
          id="token"
          value={token}
          onChange={(event) => setToken(event.target.value)}
          placeholder="snip_..."
          rows={3}
          style={{
            width: "100%",
            border: "1px solid #d1d5db",
            borderRadius: 10,
            padding: 12,
            fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
          }}
        />
      </section>

      <section className="card" style={{ marginBottom: 12 }}>
        <h2 style={{ marginTop: 0 }}>Endpoint</h2>
        {loadingCatalog ? <p>Loading endpoint catalog...</p> : null}

        {!loadingCatalog ? (
          <>
            <label htmlFor="endpoint" style={{ display: "block", fontWeight: 700, marginBottom: 8 }}>
              Select Endpoint
            </label>
            <select
              id="endpoint"
              value={selectedEndpointKey}
              onChange={(event) => {
                setSelectedEndpointKey(event.target.value)
                resetFieldState()
              }}
              style={{
                width: "100%",
                border: "1px solid #d1d5db",
                borderRadius: 10,
                padding: 10,
                marginBottom: 10
              }}
            >
              {groupedEndpoints.map(([apiName, endpoints]) => (
                <optgroup key={apiName} label={apiName}>
                  {endpoints.map((endpoint) => (
                    <option key={endpoint.endpointKey} value={endpoint.endpointKey}>
                      {endpoint.method} {endpoint.pathPattern} ({endpoint.endpointSlug})
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>

            {selectedEndpoint ? (
              <div className="code" style={{ marginBottom: 0 }}>
                <div>{selectedEndpoint.apiSlug}</div>
                <div>{selectedEndpoint.description}</div>
                <div>
                  pathSchema={selectedEndpoint.pathParamsSchemaId ?? "none"} querySchema={selectedEndpoint.querySchemaId ?? "none"} bodySchema={selectedEndpoint.requestBodySchemaId ?? "none"}
                </div>
              </div>
            ) : null}
          </>
        ) : null}
      </section>

      {selectedEndpoint && pathFields.length > 0 ? (
        <section className="card" style={{ marginBottom: 12 }}>
          <h3 style={{ marginTop: 0 }}>Path Parameters</h3>
          {pathFields.map((field) => renderInputField(field, pathValues, setPathValues))}
        </section>
      ) : null}

      {selectedEndpoint && queryFields.length > 0 ? (
        <section className="card" style={{ marginBottom: 12 }}>
          <h3 style={{ marginTop: 0 }}>Query Parameters</h3>
          {queryFields.map((field) => renderInputField(field, queryValues, setQueryValues))}
        </section>
      ) : null}

      {selectedEndpoint && bodyFields.length > 0 ? (
        <section className="card" style={{ marginBottom: 12 }}>
          <h3 style={{ marginTop: 0 }}>Request Body</h3>
          {bodyFields.map((field) => renderInputField(field, bodyValues, setBodyValues))}
        </section>
      ) : null}

      <section className="card" style={{ marginBottom: 12 }}>
        <button
          type="button"
          onClick={() => void submitSelectedEndpoint()}
          disabled={loadingCatalog || submitting || !selectedEndpoint}
          style={{
            border: 0,
            borderRadius: 10,
            padding: "10px 14px",
            background: "#1d4ed8",
            color: "#fff",
            fontWeight: 700,
            cursor: loadingCatalog || submitting || !selectedEndpoint ? "default" : "pointer"
          }}
        >
          {submitting ? "Submitting..." : "Submit Request"}
        </button>
      </section>

      {pollStatus ? (
        <section className="card" style={{ marginBottom: 12 }}>
          <strong>Polling</strong>
          <p style={{ marginBottom: 0 }}>{pollStatus}</p>
        </section>
      ) : null}

      {error ? (
        <section className="card" style={{ marginBottom: 12, borderColor: "#fca5a5" }}>
          <strong style={{ color: "#b91c1c" }}>Error</strong>
          <pre className="code" style={{ whiteSpace: "pre-wrap", marginBottom: 0 }}>{error}</pre>
        </section>
      ) : null}

      {response ? (
        <section className="card">
          <h2 style={{ marginTop: 0 }}>Response</h2>
          <pre className="code">{JSON.stringify(response, null, 2)}</pre>
        </section>
      ) : null}
    </div>
  )
}

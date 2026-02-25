"use client"

import { useEffect, useMemo, useState } from "react"

type OperationSummary = {
  operationKey: string
  submitPath: string
  providerSlug: string
  providerName: string
  operationSlug: string
  method: string
  description: string | null
}

type OperationsListResponse = {
  cacheTtlSeconds: number
  schemaSetHash: string
  operations: OperationSummary[]
}

type OperationDetailResponse = {
  schemaSetHash: string
  operation: OperationSummary
  argsSchema: Record<string, unknown> | null
}

type SubmitResponse = {
  requestId: string
  status: string
  pollTimeoutMs: number
  recommendedPollIntervalMs: number
}

type PollResponse = {
  status: string
  completionState: string
  pollAgainAfterMs: number
  result?: Record<string, unknown>
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function isSubmitResponse(value: unknown): value is SubmitResponse {
  return (
    isObject(value) &&
    typeof value.requestId === "string" &&
    typeof value.status === "string" &&
    typeof value.pollTimeoutMs === "number" &&
    typeof value.recommendedPollIntervalMs === "number"
  )
}

function isPollResponse(value: unknown): value is PollResponse {
  return (
    isObject(value) &&
    typeof value.status === "string" &&
    typeof value.completionState === "string" &&
    typeof value.pollAgainAfterMs === "number"
  )
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export function TestClient() {
  const [token, setToken] = useState("")
  const [operations, setOperations] = useState<OperationSummary[]>([])
  const [schemaSetHash, setSchemaSetHash] = useState<string>("")
  const [selectedOperation, setSelectedOperation] = useState<string>("")
  const [argsJson, setArgsJson] = useState("{}")
  const [detailJson, setDetailJson] = useState<string>("")
  const [responseJson, setResponseJson] = useState<string>("")
  const [statusText, setStatusText] = useState<string>("Idle")
  const [error, setError] = useState<string | null>(null)
  const [loadingOperations, setLoadingOperations] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  const apiBaseUrl = useMemo(() => process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:3001", [])

  async function loadOperations() {
    const trimmedToken = token.trim()
    if (!trimmedToken) {
      setError("Paste a token first.")
      return
    }

    setLoadingOperations(true)
    setError(null)
    setStatusText("Loading operations...")
    setDetailJson("")

    try {
      const response = await fetch(`${apiBaseUrl}/v3/operations`, {
        headers: { Authorization: `Bearer ${trimmedToken}` }
      })

      if (!response.ok) {
        throw new Error(`Failed to load operations (${response.status})`)
      }

      const data = (await response.json()) as OperationsListResponse
      setOperations(data.operations)
      setSchemaSetHash(data.schemaSetHash)
      if (data.operations.length > 0) {
        setSelectedOperation(data.operations[0]?.operationKey ?? "")
      }
      setStatusText(`Loaded ${data.operations.length} operations`)
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Failed to load operations")
      setStatusText("Load failed")
    } finally {
      setLoadingOperations(false)
    }
  }

  async function loadOperationDetail() {
    const trimmedToken = token.trim()
    if (!trimmedToken || !selectedOperation) {
      return
    }

    setError(null)
    setStatusText("Loading operation detail...")

    try {
      const response = await fetch(
        `${apiBaseUrl}/v3/operations/${encodeURIComponent(selectedOperation)}`,
        {
          headers: { Authorization: `Bearer ${trimmedToken}` }
        }
      )

      if (!response.ok) {
        throw new Error(`Failed to load operation detail (${response.status})`)
      }

      const data = (await response.json()) as OperationDetailResponse
      setDetailJson(JSON.stringify(data.argsSchema ?? {}, null, 2))
      setSchemaSetHash(data.schemaSetHash)
      setStatusText("Operation detail loaded")
    } catch (detailError) {
      setError(detailError instanceof Error ? detailError.message : "Failed to load operation detail")
      setStatusText("Detail load failed")
    }
  }

  useEffect(() => {
    if (!selectedOperation) {
      return
    }

    void loadOperationDetail()
  }, [selectedOperation])

  async function submit() {
    const trimmedToken = token.trim()
    if (!trimmedToken) {
      setError("Paste a token first.")
      return
    }

    if (!selectedOperation) {
      setError("Select an operation first.")
      return
    }
    const selectedOperationRecord = operations.find((operation) => operation.operationKey === selectedOperation)
    if (!selectedOperationRecord) {
      setError("Selected operation is unavailable.")
      return
    }

    let args: Record<string, unknown>
    try {
      args = JSON.parse(argsJson) as Record<string, unknown>
    } catch {
      setError("Args must be valid JSON object.")
      return
    }

    setSubmitting(true)
    setError(null)
    setResponseJson("")
    setStatusText("Submitting operation...")

    try {
      const submitRes = await fetch(`${apiBaseUrl}${selectedOperationRecord.submitPath}`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${trimmedToken}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          input: args,
          clientSchemaSetHash: schemaSetHash || undefined
        })
      })

      const submitData = await submitRes.json()
      if (!submitRes.ok || !isSubmitResponse(submitData)) {
        setResponseJson(JSON.stringify(submitData, null, 2))
        throw new Error(`Submit failed (${submitRes.status})`)
      }

      const timeoutMs = submitData.pollTimeoutMs
      const startedAt = Date.now()
      setStatusText(`Polling ${submitData.requestId}...`)

      while (Date.now() - startedAt < timeoutMs) {
        const pollRes = await fetch(`${apiBaseUrl}/v3/operation-requests/${submitData.requestId}`, {
          headers: { Authorization: `Bearer ${trimmedToken}` }
        })
        const pollData = await pollRes.json()
        if (!pollRes.ok || !isPollResponse(pollData)) {
          setResponseJson(JSON.stringify(pollData, null, 2))
          throw new Error(`Poll failed (${pollRes.status})`)
        }

        if (pollData.completionState !== "NOT_COMPLETED") {
          setResponseJson(JSON.stringify({ requestId: submitData.requestId, ...pollData }, null, 2))
          setStatusText(`Completed with ${pollData.status}`)
          return
        }

        await sleep(Math.max(pollData.pollAgainAfterMs, 100))
      }

      throw new Error("Polling timed out")
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Submit failed")
      setStatusText("Failed")
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="container">
      <section className="card" style={{ marginBottom: 12 }}>
        <h1 style={{ marginTop: 0 }}>Operation Test Builder (v3)</h1>
        <p className="muted">Load operations, inspect input schema, and submit typed operation requests.</p>
      </section>

      <section className="card" style={{ marginBottom: 12 }}>
        <label style={{ display: "block", fontWeight: 700, marginBottom: 6 }}>Agent Token</label>
        <textarea
          rows={3}
          value={token}
          onChange={(event) => setToken(event.target.value)}
          placeholder="snip_..."
          style={{ width: "100%", borderRadius: 8, border: "1px solid #ddd", padding: 10 }}
        />
        <button
          type="button"
          onClick={() => void loadOperations()}
          disabled={loadingOperations}
          style={{ marginTop: 10, padding: "8px 12px", borderRadius: 8, border: "1px solid #ddd", cursor: "pointer" }}
        >
          {loadingOperations ? "Loading..." : "Load operations"}
        </button>
      </section>

      <section className="card" style={{ marginBottom: 12 }}>
        <label style={{ display: "block", fontWeight: 700, marginBottom: 6 }}>Operation</label>
        <select
          value={selectedOperation}
          onChange={(event) => setSelectedOperation(event.target.value)}
          style={{ width: "100%", borderRadius: 8, border: "1px solid #ddd", padding: 10 }}
        >
          {operations.map((operation) => (
            <option key={operation.operationKey} value={operation.operationKey}>
              {operation.providerName} · {operation.operationKey}
            </option>
          ))}
        </select>
      </section>

      <section className="card" style={{ marginBottom: 12 }}>
        <h2 style={{ marginTop: 0 }}>Args Schema</h2>
        <pre className="code" style={{ whiteSpace: "pre-wrap" }}>
          {detailJson || "Load operations and select one to inspect input schema."}
        </pre>
      </section>

      <section className="card" style={{ marginBottom: 12 }}>
        <h2 style={{ marginTop: 0 }}>Args JSON</h2>
        <textarea
          rows={10}
          value={argsJson}
          onChange={(event) => setArgsJson(event.target.value)}
          style={{ width: "100%", borderRadius: 8, border: "1px solid #ddd", padding: 10, fontFamily: "monospace" }}
        />
        <button
          type="button"
          onClick={() => void submit()}
          disabled={submitting || !selectedOperation}
          style={{ marginTop: 10, padding: "8px 12px", borderRadius: 8, border: "1px solid #ddd", cursor: "pointer" }}
        >
          {submitting ? "Submitting..." : "Submit operation"}
        </button>
      </section>

      <section className="card">
        <h2 style={{ marginTop: 0 }}>Status</h2>
        <p>{statusText}</p>
        {error ? <p style={{ color: "#b91c1c" }}>{error}</p> : null}
        {responseJson ? <pre className="code">{responseJson}</pre> : null}
      </section>
    </main>
  )
}

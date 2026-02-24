"use client"

import { useMemo, useState } from "react"

type TrackingResponse = {
  requestId: string
  status: string
  completionState: string
  resultReason: string | null
  createdAt: string
  updatedAt: string
  durationMs: number | null
  pollAgainAfterMs: number
  method: string
  requestUrl: string
  threadId: string | null
  threadType: string | null
  autoExecutionTargetUserDeviceId: string | null
  approval: {
    required: boolean
    status: string | null
    requestedAt: string | null
    respondedAt: string | null
    expiresAt: string | null
    approvedBySessionId: string | null
  }
  executedBySessionId: string | null
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function isTrackingResponse(value: unknown): value is TrackingResponse {
  return (
    isObject(value) &&
    typeof value.requestId === "string" &&
    typeof value.status === "string" &&
    typeof value.createdAt === "string" &&
    isObject(value.approval)
  )
}

export function RequestTrackerClient() {
  const [token, setToken] = useState("")
  const [requestId, setRequestId] = useState("")
  const [trackingJson, setTrackingJson] = useState("")
  const [statusText, setStatusText] = useState("Idle")
  const [lastFetchedAt, setLastFetchedAt] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const apiBaseUrl = useMemo(() => process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:3001", [])

  async function fetchTracking() {
    const trimmedToken = token.trim()
    const trimmedRequestId = requestId.trim()
    if (!trimmedToken) {
      setError("Paste a token first.")
      return
    }
    if (!trimmedRequestId) {
      setError("Enter a request ID.")
      return
    }

    setLoading(true)
    setError(null)
    setStatusText("Fetching request...")

    try {
      const response = await fetch(`${apiBaseUrl}/v3/operation-requests/${encodeURIComponent(trimmedRequestId)}/tracking`, {
        headers: { Authorization: `Bearer ${trimmedToken}` }
      })

      const data = (await response.json()) as unknown
      if (!response.ok) {
        setTrackingJson(JSON.stringify(data, null, 2))
        throw new Error(`Failed to fetch request (${response.status})`)
      }

      if (!isTrackingResponse(data)) {
        setTrackingJson(JSON.stringify(data, null, 2))
        throw new Error("Unexpected tracking response shape")
      }

      setTrackingJson(JSON.stringify(data, null, 2))
      setLastFetchedAt(new Date().toISOString())
      setStatusText(`Fetched ${data.requestId} (${data.status})`)
    } catch (fetchError) {
      setError(fetchError instanceof Error ? fetchError.message : "Failed to fetch request")
      setStatusText("Fetch failed")
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="container">
      <section className="card" style={{ marginBottom: 12 }}>
        <h1 style={{ marginTop: 0 }}>Operation Request Tracker</h1>
        <p className="muted">Track a request by ID, including creation time, approval status, and latest result.</p>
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

        <label style={{ display: "block", fontWeight: 700, marginTop: 12, marginBottom: 6 }}>Request ID</label>
        <input
          value={requestId}
          onChange={(event) => setRequestId(event.target.value)}
          placeholder="request UUID"
          style={{ width: "100%", borderRadius: 8, border: "1px solid #ddd", padding: 10 }}
        />

        <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
          <button
            type="button"
            onClick={() => void fetchTracking()}
            disabled={loading}
            style={{ padding: "8px 12px", borderRadius: 8, border: "1px solid #ddd", cursor: "pointer" }}
          >
            {loading ? "Loading..." : "Fetch request"}
          </button>
          <button
            type="button"
            onClick={() => void fetchTracking()}
            disabled={loading || requestId.trim().length === 0}
            style={{ padding: "8px 12px", borderRadius: 8, border: "1px solid #ddd", cursor: "pointer" }}
          >
            Refresh
          </button>
        </div>
      </section>

      <section className="card" style={{ marginBottom: 12 }}>
        <strong>Status:</strong> {statusText}
        {lastFetchedAt ? (
          <div className="muted" style={{ marginTop: 6 }}>
            Last fetched at: {new Date(lastFetchedAt).toLocaleString()}
          </div>
        ) : null}
        {error ? (
          <p style={{ marginTop: 10, color: "#b91c1c", fontWeight: 600 }}>
            Error:
            {" "}
            {error}
          </p>
        ) : null}
      </section>

      <section className="card">
        <h2 style={{ marginTop: 0 }}>Tracking JSON</h2>
        <pre className="code">{trackingJson || "{}"}</pre>
      </section>
    </main>
  )
}

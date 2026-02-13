"use client"

import { useState } from "react"

type ProxyResponse = {
  requestUrl: string
  requestBody?: Record<string, unknown>
  responseBody: Record<string, unknown> | null
  result: string
  resultReason: string
  userContext?: string
}

export function TestClient() {
  const [token, setToken] = useState("")
  const [loading, setLoading] = useState(false)
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [response, setResponse] = useState<ProxyResponse | null>(null)

  async function runTest() {
    setError(null)
    setResponse(null)

    const trimmed = token.trim()
    if (!trimmed) {
      setError("Paste an agent token first.")
      return
    }

    setLoading(true)
    try {
      const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:3001"
      const res = await fetch(`${apiBaseUrl}/proxy`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${trimmed}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          endpoint: "/calendar/v3/calendars/primary/events",
          method: "GET"
        })
      })

      const data = (await res.json()) as ProxyResponse
      if (!res.ok) {
        setError(
          typeof data === "object" && data && "resultReason" in data
            ? String(data.resultReason)
            : `Request failed (${res.status})`
        )
      }

      setResponse(data)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unknown error")
    } finally {
      setLoading(false)
    }
  }

  async function createCalendarEvent() {
    setError(null)
    setResponse(null)

    const trimmed = token.trim()
    if (!trimmed) {
      setError("Paste an agent token first.")
      return
    }

    setCreating(true)
    try {
      const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:3001"
      const now = new Date()
      const start = new Date(now)
      start.setDate(start.getDate() + 1)
      start.setHours(10, 0, 0, 0)
      const end = new Date(start)
      end.setMinutes(end.getMinutes() + 30)
      const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"

      const res = await fetch(`${apiBaseUrl}/proxy`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${trimmed}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          endpoint: "/calendar/v3/calendars/primary/events",
          method: "POST",
          query: {
            sendUpdates: "all"
          },
          body: {
            summary: "Snip test event",
            description: "Created from /test page",
            start: {
              dateTime: start.toISOString(),
              timeZone
            },
            end: {
              dateTime: end.toISOString(),
              timeZone
            }
          }
        })
      })

      const data = (await res.json()) as ProxyResponse
      if (!res.ok) {
        setError(
          typeof data === "object" && data && "resultReason" in data
            ? String(data.resultReason)
            : `Request failed (${res.status})`
        )
      }

      setResponse(data)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unknown error")
    } finally {
      setCreating(false)
    }
  }

  return (
    <div className="container">
      <section className="card" style={{ marginBottom: 12 }}>
        <h1 style={{ marginTop: 0 }}>Proxy Test (Dev Only)</h1>
        <p className="muted">
          This sends a hardcoded proxy request to fetch Google Calendar events from{" "}
          <code>/calendar/v3/calendars/primary/events</code>.
        </p>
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
          rows={4}
          style={{
            width: "100%",
            border: "1px solid #d1d5db",
            borderRadius: 10,
            padding: 12,
            fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
          }}
        />
        <button
          type="button"
          onClick={() => void runTest()}
          disabled={loading || creating}
          style={{
            marginTop: 10,
            border: 0,
            borderRadius: 10,
            padding: "10px 14px",
            background: "#0f766e",
            color: "#fff",
            fontWeight: 700,
            cursor: loading ? "default" : "pointer"
          }}
        >
          {loading ? "Requesting..." : "Fetch Calendar Events"}
        </button>
        <button
          type="button"
          onClick={() => void createCalendarEvent()}
          disabled={loading || creating}
          style={{
            marginTop: 10,
            marginLeft: 8,
            border: 0,
            borderRadius: 10,
            padding: "10px 14px",
            background: "#1d4ed8",
            color: "#fff",
            fontWeight: 700,
            cursor: loading || creating ? "default" : "pointer"
          }}
        >
          {creating ? "Creating..." : "Create Calendar Event"}
        </button>
      </section>

      {error ? (
        <section className="card" style={{ marginBottom: 12, borderColor: "#fca5a5" }}>
          <strong style={{ color: "#b91c1c" }}>Error</strong>
          <p style={{ marginBottom: 0 }}>{error}</p>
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

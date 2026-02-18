"use client"

import { useState } from "react"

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

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export function TestClient() {
  const [token, setToken] = useState("")
  const [loading, setLoading] = useState(false)
  const [creating, setCreating] = useState(false)
  const [loadingReminders, setLoadingReminders] = useState(false)
  const [creatingReminder, setCreatingReminder] = useState(false)
  const [reminderTitle, setReminderTitle] = useState("Snip test reminder")
  const [reminderNotes, setReminderNotes] = useState("Created from /test page")
  const [pollStatus, setPollStatus] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [response, setResponse] = useState<Record<string, unknown> | null>(null)

  function requireToken(): string | null {
    const trimmed = token.trim()
    if (!trimmed) {
      setError("Paste an agent token first.")
      return null
    }
    return trimmed
  }

  async function sendProxyRequest(payload: Record<string, unknown>, bearerToken: string) {
    const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:3001"
    const submitRes = await fetch(`${apiBaseUrl}/v1/proxy-requests`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${bearerToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload)
    })

    const submitData = (await submitRes.json()) as ProxySubmitResponse | { message?: string }
    if (!submitRes.ok || !("requestId" in submitData)) {
      const message = "message" in submitData && submitData.message ? submitData.message : `Request failed (${submitRes.status})`
      setError(message)
      return
    }

    const startedAt = Date.now()
    const timeoutMs = Math.max(submitData.pollTimeoutSeconds, 1) * 1000
    const defaultPollMs = Math.max(submitData.recommendedPollIntervalSeconds, 1) * 1000

    setPollStatus(`Submitted ${submitData.requestId}. Polling...`)

    while (Date.now() - startedAt <= timeoutMs) {
      const pollRes = await fetch(`${apiBaseUrl}/v1/proxy-requests/${submitData.requestId}`, {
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

  async function runTest() {
    setError(null)
    setResponse(null)
    setPollStatus(null)

    const trimmed = requireToken()
    if (!trimmed) {
      return
    }

    setLoading(true)
    try {
      await sendProxyRequest(
        {
          endpoint: "/calendar/v3/calendars/primary/events",
          method: "GET"
        },
        trimmed
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unknown error")
    } finally {
      setLoading(false)
    }
  }

  async function createCalendarEvent() {
    setError(null)
    setResponse(null)
    setPollStatus(null)

    const trimmed = requireToken()
    if (!trimmed) {
      return
    }

    setCreating(true)
    try {
      const now = new Date()
      const start = new Date(now)
      start.setDate(start.getDate() + 1)
      start.setHours(10, 0, 0, 0)
      const end = new Date(start)
      end.setMinutes(end.getMinutes() + 30)
      const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"

      await sendProxyRequest(
        {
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
        },
        trimmed
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unknown error")
    } finally {
      setCreating(false)
    }
  }

  async function fetchReminders() {
    setError(null)
    setResponse(null)
    setPollStatus(null)

    const trimmed = requireToken()
    if (!trimmed) {
      return
    }

    setLoadingReminders(true)
    try {
      await sendProxyRequest(
        {
          endpoint: "/reminders",
          method: "GET"
        },
        trimmed
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unknown error")
    } finally {
      setLoadingReminders(false)
    }
  }

  async function createReminder() {
    setError(null)
    setResponse(null)
    setPollStatus(null)

    const trimmed = requireToken()
    if (!trimmed) {
      return
    }

    const title = reminderTitle.trim()
    if (!title) {
      setError("Reminder title is required.")
      return
    }

    setCreatingReminder(true)
    try {
      await sendProxyRequest(
        {
          endpoint: "/reminders",
          method: "POST",
          body: {
            title,
            notes: reminderNotes.trim() || undefined
          }
        },
        trimmed
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unknown error")
    } finally {
      setCreatingReminder(false)
    }
  }

  return (
    <div className="container">
      <section className="card" style={{ marginBottom: 12 }}>
        <h1 style={{ marginTop: 0 }}>Proxy Test (Dev Only)</h1>
        <p className="muted">
          Run hardcoded proxy requests for Google Calendar and Apple Reminders.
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
          disabled={loading || creating || loadingReminders || creatingReminder}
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
          disabled={loading || creating || loadingReminders || creatingReminder}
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

      <section className="card" style={{ marginBottom: 12 }}>
        <h2 style={{ marginTop: 0 }}>Reminders</h2>
        <button
          type="button"
          onClick={() => void fetchReminders()}
          disabled={loading || creating || loadingReminders || creatingReminder}
          style={{
            border: 0,
            borderRadius: 10,
            padding: "10px 14px",
            background: "#0f766e",
            color: "#fff",
            fontWeight: 700,
            cursor: loading || creating || loadingReminders || creatingReminder ? "default" : "pointer"
          }}
        >
          {loadingReminders ? "Requesting..." : "Fetch Reminders"}
        </button>

        <div style={{ marginTop: 12 }}>
          <label htmlFor="reminder-title" style={{ display: "block", fontWeight: 700, marginBottom: 8 }}>
            Reminder Title
          </label>
          <input
            id="reminder-title"
            value={reminderTitle}
            onChange={(event) => setReminderTitle(event.target.value)}
            placeholder="Snip test reminder"
            style={{
              width: "100%",
              border: "1px solid #d1d5db",
              borderRadius: 10,
              padding: 12
            }}
          />
        </div>

        <div style={{ marginTop: 10 }}>
          <label htmlFor="reminder-notes" style={{ display: "block", fontWeight: 700, marginBottom: 8 }}>
            Reminder Notes (optional)
          </label>
          <textarea
            id="reminder-notes"
            value={reminderNotes}
            onChange={(event) => setReminderNotes(event.target.value)}
            placeholder="Created from /test page"
            rows={3}
            style={{
              width: "100%",
              border: "1px solid #d1d5db",
              borderRadius: 10,
              padding: 12
            }}
          />
        </div>

        <button
          type="button"
          onClick={() => void createReminder()}
          disabled={loading || creating || loadingReminders || creatingReminder}
          style={{
            marginTop: 10,
            border: 0,
            borderRadius: 10,
            padding: "10px 14px",
            background: "#1d4ed8",
            color: "#fff",
            fontWeight: 700,
            cursor: loading || creating || loadingReminders || creatingReminder ? "default" : "pointer"
          }}
        >
          {creatingReminder ? "Creating..." : "Create Reminder"}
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

"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? "https://bli.ngrok.app"
const GOOGLE_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? ""
const STORAGE_KEY = "snip_web_session_v1"
const INSTALL_ID_KEY = "snip_web_install_id"

type SessionState = {
  accessToken: string
  refreshToken: string
}

type PendingAgentGrant = {
  user_code: string
  status: string
  platform: string
  client_name: string | null
  device_name: string | null
  agent_name: string | null
  expires_at: string
  created_at: string
}

type ApprovalSuccess = {
  status: string
  agent_client_id: string
}

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (config: { client_id: string; callback: (response: { credential: string }) => void }) => void
          renderButton: (element: HTMLElement, options: Record<string, unknown>) => void
        }
      }
    }
  }
}

function loadStoredSession(): SessionState | null {
  if (typeof window === "undefined") {
    return null
  }

  const raw = window.localStorage.getItem(STORAGE_KEY)
  if (!raw) {
    return null
  }

  try {
    const parsed = JSON.parse(raw) as Partial<SessionState>
    if (!parsed.accessToken || !parsed.refreshToken) {
      return null
    }
    return {
      accessToken: parsed.accessToken,
      refreshToken: parsed.refreshToken
    }
  } catch {
    return null
  }
}

function saveSession(session: SessionState | null) {
  if (typeof window === "undefined") {
    return
  }

  if (!session) {
    window.localStorage.removeItem(STORAGE_KEY)
    return
  }

  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(session))
}

function getInstallId(): string {
  if (typeof window === "undefined") {
    return "web-install"
  }

  const existing = window.localStorage.getItem(INSTALL_ID_KEY)
  if (existing) {
    return existing
  }

  const generated = window.crypto?.randomUUID?.() ?? `web-${Date.now()}`
  window.localStorage.setItem(INSTALL_ID_KEY, generated)
  return generated
}

async function callApi<T>(
  path: string,
  options: {
    method?: string
    body?: unknown
    accessToken?: string
  } = {}
): Promise<{ ok: true; data: T } | { ok: false; status: number; message: string }> {
  const encodedBody = options.body === undefined ? null : JSON.stringify(options.body)
  const response = await fetch(`${API_BASE_URL}/${path}`, {
    method: options.method ?? "GET",
    headers: {
      "Content-Type": "application/json",
      ...(options.accessToken ? { Authorization: `Bearer ${options.accessToken}` } : {})
    },
    body: encodedBody
  })

  const text = await response.text()
  const payload = text ? (JSON.parse(text) as { message?: string }) : {}
  if (!response.ok) {
    return {
      ok: false,
      status: response.status,
      message: payload.message ?? `HTTP ${response.status}`
    }
  }

  return { ok: true, data: (text ? JSON.parse(text) : {}) as T }
}

export default function ConnectClient({ userCode }: { userCode: string }) {
  const googleButtonRef = useRef<HTMLDivElement>(null)
  const [session, setSession] = useState<SessionState | null>(null)
  const [grant, setGrant] = useState<PendingAgentGrant | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const isCodeValid = useMemo(() => /^\d{8}$/.test(userCode), [userCode])

  const applySession = useCallback((next: SessionState | null) => {
    setSession(next)
    saveSession(next)
  }, [])

  const refreshAccessToken = useCallback(async (): Promise<string | null> => {
    if (!session?.refreshToken) {
      return null
    }

    const refreshResult = await callApi<{
      accessToken: string
      refreshToken: string
    }>("auth/refresh", {
      method: "POST",
      body: {
        refreshToken: session.refreshToken
      }
    })

    if (!refreshResult.ok) {
      applySession(null)
      return null
    }

    const nextSession: SessionState = {
      accessToken: refreshResult.data.accessToken,
      refreshToken: refreshResult.data.refreshToken
    }
    applySession(nextSession)
    return nextSession.accessToken
  }, [applySession, session?.refreshToken])

  const authedCall = useCallback(
    async <T,>(path: string, options: { method?: string; body?: unknown } = {}) => {
      const currentToken = session?.accessToken
      if (!currentToken) {
        return { ok: false as const, status: 401, message: "Unauthorized" }
      }

      const firstTry = await callApi<T>(path, { ...options, accessToken: currentToken })
      if (firstTry.ok || firstTry.status !== 401) {
        return firstTry
      }

      const refreshed = await refreshAccessToken()
      if (!refreshed) {
        return { ok: false as const, status: 401, message: "Unauthorized" }
      }

      return callApi<T>(path, { ...options, accessToken: refreshed })
    },
    [refreshAccessToken, session?.accessToken]
  )

  const loadGrant = useCallback(async () => {
    if (!isCodeValid) {
      setError("Code expired or invalid.")
      setIsLoading(false)
      return
    }

    if (!session?.accessToken) {
      setGrant(null)
      setIsLoading(false)
      return
    }

    setIsLoading(true)
    setError(null)
    setMessage(null)

    const result = await authedCall<PendingAgentGrant>(`v3/agent-grant/${userCode}`)
    if (!result.ok) {
      setGrant(null)
      if (result.status === 401) {
        setError("Please sign in to continue.")
      } else if (result.status === 404) {
        setError("Code expired or invalid.")
      } else {
        setError(result.message)
      }
      setIsLoading(false)
      return
    }

    setGrant(result.data)
    setIsLoading(false)
  }, [authedCall, isCodeValid, session?.accessToken, userCode])

  useEffect(() => {
    applySession(loadStoredSession())
  }, [applySession])

  useEffect(() => {
    void loadGrant()
  }, [loadGrant])

  useEffect(() => {
    if (!session || !isCodeValid) {
      return
    }
    const isMobile = /iphone|ipad|ipod|android/i.test(window.navigator.userAgent)
    if (!isMobile) {
      return
    }

    const timer = window.setTimeout(() => {
      window.location.href = `snip://connect/${userCode}`
    }, 600)

    return () => window.clearTimeout(timer)
  }, [isCodeValid, session, userCode])

  useEffect(() => {
    if (session || !googleButtonRef.current || !GOOGLE_CLIENT_ID) {
      return
    }

    const script = document.createElement("script")
    script.src = "https://accounts.google.com/gsi/client"
    script.async = true
    script.defer = true
    script.onload = () => {
      if (!window.google || !googleButtonRef.current) {
        return
      }

      window.google.accounts.id.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: async (response) => {
          const login = await callApi<{
            accessToken: string
            refreshToken: string
          }>("auth/login", {
            method: "POST",
            body: {
              authService: "GOOGLE",
              idToken: response.credential,
              installId: getInstallId(),
              device: {
                platform: "WEB",
                name: window.navigator.userAgent.slice(0, 120)
              }
            }
          })

          if (!login.ok) {
            setError(`Login failed: ${login.message}`)
            return
          }

          applySession({
            accessToken: login.data.accessToken,
            refreshToken: login.data.refreshToken
          })
        }
      })

      window.google.accounts.id.renderButton(googleButtonRef.current, {
        theme: "outline",
        size: "large",
        type: "standard",
        text: "signin_with"
      })
    }

    document.head.appendChild(script)

    return () => {
      script.remove()
    }
  }, [applySession, session])

  const approve = useCallback(async () => {
    if (!session || !isCodeValid) {
      return
    }

    setIsSubmitting(true)
    setError(null)
    setMessage(null)
    const result = await authedCall<ApprovalSuccess>("v3/agent-grant/approve", {
      method: "POST",
      body: { user_code: userCode }
    })
    setIsSubmitting(false)

    if (!result.ok) {
      if (result.status === 404) {
        setError("Code expired or invalid.")
      } else if (result.status === 409) {
        setError("Already handled.")
      } else {
        setError(result.message)
      }
      return
    }

    setGrant(null)
    setMessage("Approved. You can return to Telegram and continue.")
  }, [authedCall, isCodeValid, session, userCode])

  const deny = useCallback(async () => {
    if (!session || !isCodeValid) {
      return
    }

    setIsSubmitting(true)
    setError(null)
    setMessage(null)
    const result = await authedCall<{ status: string }>("v3/agent-grant/deny", {
      method: "POST",
      body: { user_code: userCode }
    })
    setIsSubmitting(false)

    if (!result.ok) {
      if (result.status === 404) {
        setError("Code expired or invalid.")
      } else if (result.status === 409) {
        setError("Already handled.")
      } else {
        setError(result.message)
      }
      return
    }

    setGrant(null)
    setMessage("Request denied.")
  }, [authedCall, isCodeValid, session, userCode])

  return (
    <main>
      <section className="card">
        <h1 style={{ marginTop: 0 }}>Connect Snip</h1>
        <p className="muted">Approve or deny agent access for code {userCode}.</p>

        <p className="spacer">
          <a className="btn" href={`snip://connect/${userCode}`}>
            Open in Snip App
          </a>
        </p>

        {!isCodeValid ? <p className="error">Code expired or invalid.</p> : null}

        {!session ? (
          <>
            <p className="muted">Sign in to review this request.</p>
            {GOOGLE_CLIENT_ID ? (
              <div ref={googleButtonRef} />
            ) : (
              <p className="error">Missing `NEXT_PUBLIC_GOOGLE_CLIENT_ID` for web login.</p>
            )}
          </>
        ) : null}

        {isLoading && session ? <p className="muted">Loading request details...</p> : null}

        {grant ? (
          <>
            <div className="row">
              <strong>Platform</strong>
              <span>{grant.platform}</span>
            </div>
            <div className="row">
              <strong>Client</strong>
              <span>{grant.client_name ?? "Unknown"}</span>
            </div>
            <div className="row">
              <strong>Agent</strong>
              <span>{grant.agent_name ?? "Unknown"}</span>
            </div>
            <div className="row">
              <strong>Device</strong>
              <span>{grant.device_name ?? "Unknown"}</span>
            </div>
            <div className="row">
              <strong>Expires</strong>
              <span>{new Date(grant.expires_at).toLocaleString()}</span>
            </div>

            <div className="actions">
              <button className="primary" onClick={approve} disabled={isSubmitting}>
                Approve
              </button>
              <button className="danger" onClick={deny} disabled={isSubmitting}>
                Deny
              </button>
            </div>
          </>
        ) : null}

        {error ? <p className="error spacer">{error}</p> : null}
        {message ? <p className="success spacer">{message}</p> : null}

        {session ? (
          <p className="spacer">
            <button
              onClick={() => {
                applySession(null)
                setGrant(null)
                setError(null)
                setMessage(null)
              }}
            >
              Sign out
            </button>
          </p>
        ) : null}
      </section>
    </main>
  )
}

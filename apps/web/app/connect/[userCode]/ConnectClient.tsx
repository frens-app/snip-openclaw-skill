"use client"

import { useMemo, useState } from "react"

export default function ConnectClient({ userCode }: { userCode: string }) {
  const [copied, setCopied] = useState(false)
  const isCodeValid = useMemo(() => /^\d{8}$/.test(userCode), [userCode])

  async function copyCode() {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(userCode)
      } else {
        const textarea = document.createElement("textarea")
        textarea.value = userCode
        textarea.style.position = "fixed"
        textarea.style.opacity = "0"
        document.body.appendChild(textarea)
        textarea.focus()
        textarea.select()
        document.execCommand("copy")
        document.body.removeChild(textarea)
      }
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      setCopied(false)
    }
  }

  return (
    <main>
      <section className="card">
        <h1 style={{ marginTop: 0 }}>Connect Snip</h1>
        <p className="muted">Use this code in the Snip app.</p>

        <p className="spacer" style={{ fontSize: "2rem", letterSpacing: "0.08em", fontWeight: 700 }}>
          {userCode}
        </p>

        <p>
          <button className="primary" onClick={copyCode} disabled={!isCodeValid}>
            Copy Code
          </button>
        </p>

        {!isCodeValid ? <p className="error spacer">Code expired or invalid.</p> : null}
        {copied ? <p className="success spacer">Code copied.</p> : null}
      </section>
    </main>
  )
}

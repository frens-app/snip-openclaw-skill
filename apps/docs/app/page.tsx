import Link from "next/link"
import { AGENT_BRANDING_BY_ID } from "../lib/agentBranding"

export default function DocsHomePage() {
  const supportedAgents = Object.values(AGENT_BRANDING_BY_ID)

  return (
    <main className="container">
      <div className="card" style={{ marginBottom: 12 }}>
        <h1 style={{ marginTop: 0 }}>Snip Docs</h1>
        <p className="muted" style={{ marginBottom: 0 }}>
          Snip is an API gateway permission layer for AI agents. Use these docs to integrate quickly.
        </p>
      </div>

      <div className="grid cols-2">
        <section className="card">
          <h2 style={{ marginTop: 0 }}>For Humans</h2>
          <p className="muted">
            Read integration behavior, approval model, and endpoint expectations before deploying.
          </p>
          <ul>
            <li>Submit + poll semantic operation requests for all upstream API calls</li>
            <li>Per-endpoint token permissions</li>
            <li>Optional user approval for sensitive actions</li>
          </ul>
        </section>

        <section className="card">
          <h2 style={{ marginTop: 0 }}>For LLMs</h2>
          <p className="muted">
            Canonical machine-readable docs are exposed by the API and can be consumed directly.
          </p>
          <p className="code">GET /public/llm-docs/v3</p>
          <p style={{ marginBottom: 0 }}>
            <Link href="/reference">Open live API reference</Link>
          </p>
          <p style={{ marginBottom: 0 }}>
            <Link href="/test">Open operation test builder</Link>
          </p>
          <p style={{ marginBottom: 0 }}>
            <Link href="/request-tracker">Open request tracker</Link>
          </p>
        </section>
      </div>

      <section className="card" style={{ marginTop: 12 }}>
        <h2 style={{ marginTop: 0 }}>Supported Agent Branding</h2>
        <div className="grid cols-2">
          {supportedAgents.map((agent) => {
            const idVar = agent.id.toLowerCase().replaceAll("_", "-")
            return (
              <div
                key={agent.id}
                className="card"
                style={{
                  background: `linear-gradient(135deg, var(--agent-${idVar}-gradient-start), var(--agent-${idVar}-gradient-end))`,
                  color: `var(--agent-${idVar}-primary-text)`,
                  borderColor: `var(--agent-${idVar}-border, transparent)`
                }}
              >
                <strong>{agent.displayName}</strong>
                <p style={{ marginBottom: 0, color: `var(--agent-${idVar}-secondary-text)` }}>{agent.id}</p>
              </div>
            )
          })}
        </div>
      </section>
    </main>
  )
}

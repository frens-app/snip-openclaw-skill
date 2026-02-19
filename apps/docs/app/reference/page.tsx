import { fetchLlmDocsV2 } from "../../lib/docs"

export default async function ReferencePage() {
  const docs = await fetchLlmDocsV2()

  return (
    <main className="container">
      <section className="card" style={{ marginBottom: 12 }}>
        <h1 style={{ marginTop: 0 }}>API Reference</h1>
        <p className="muted">{docs.description}</p>
        <p className="code" style={{ marginBottom: 0 }}>
          API Base URL: {docs.apiBaseUrl}
        </p>
      </section>

      <section className="card" style={{ marginBottom: 12 }}>
        <h2 style={{ marginTop: 0 }}>Core Endpoints (v2)</h2>
        <p className="code">
          {docs.endpoints.proxySubmit.method} {docs.endpoints.proxySubmit.path}
        </p>
        <p className="code">
          {docs.endpoints.proxyResult.method} {docs.endpoints.proxyResult.path}
        </p>
        <p className="code">
          {docs.endpoints.permissions.method} {docs.endpoints.permissions.path}
        </p>
        <p className="code">
          {docs.endpoints.openApi.method} {docs.endpoints.openApi.path}
        </p>
      </section>

      <section className="card" style={{ marginBottom: 12 }}>
        <h2 style={{ marginTop: 0 }}>Schema References</h2>
        <p className="code">
          Proxy submit request: {docs.endpoints.proxySubmit.requestSchemaId}
        </p>
        <p className="code">
          Proxy submit response: {docs.endpoints.proxySubmit.responseSchemaId}
        </p>
        <p className="code">
          Proxy poll response: {docs.endpoints.proxyResult.responseSchemaId}
        </p>
        <p className="code">
          Permissions response: {docs.endpoints.permissions.responseSchemaId}
        </p>
      </section>

      <section className="card" style={{ marginBottom: 12 }}>
        <h2 style={{ marginTop: 0 }}>Behavior</h2>
        <p>
          Approval wait timeout: <strong>{docs.behaviors.approvals.manualModeTimeoutSeconds}s</strong>
        </p>
        <ul>
          {docs.behaviors.approvals.notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      </section>

      <section className="card">
        <h2 style={{ marginTop: 0 }}>Supported APIs</h2>
        <div className="grid">
          {docs.supportedApis.map((api) => (
            <article key={api.apiSlug} className="card" style={{ padding: 14 }}>
              <h3 style={{ marginTop: 0, marginBottom: 6 }}>{api.apiName}</h3>
              <p className="muted" style={{ marginTop: 0 }}>
                {api.apiSlug} · {api.baseUrl}
              </p>
              <div className="grid">
                {api.endpoints.map((endpoint) => (
                  <div key={`${api.apiSlug}-${endpoint.endpointSlug}`} className="code">
                    <div>
                      <strong>{endpoint.httpMethod}</strong> {endpoint.pathPattern}
                    </div>
                    <div>{endpoint.endpointContractKey}</div>
                    <div>
                      {endpoint.operationType} · {endpoint.defaultApprovalMode}
                    </div>
                    <div>
                      reqBody={endpoint.requestBodySchemaId ?? "none"} query={endpoint.querySchemaId ?? "none"}
                    </div>
                    <div>response={endpoint.responseSchemaId}</div>
                  </div>
                ))}
              </div>
            </article>
          ))}
        </div>
      </section>
    </main>
  )
}

import { fetchLlmDocsV3 } from "../../lib/docs"

export default async function ReferencePage() {
  const docs = await fetchLlmDocsV3()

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
        <h2 style={{ marginTop: 0 }}>Core Endpoints (v3)</h2>
        <p className="code">
          {docs.endpoints.operations.method} {docs.endpoints.operations.path}
        </p>
        <p className="code">
          {docs.endpoints.operationDetail.method} {docs.endpoints.operationDetail.path}
        </p>
        <p className="code">
          {docs.endpoints.operationSubmitTemplate.method} {docs.endpoints.operationSubmitTemplate.pathTemplate}
        </p>
        <p className="code">
          {docs.endpoints.operationResult.method} {docs.endpoints.operationResult.path}
        </p>
        <p className="code">
          {docs.endpoints.openApi.method} {docs.endpoints.openApi.path}
        </p>
      </section>

      <section className="card" style={{ marginBottom: 12 }}>
        <h2 style={{ marginTop: 0 }}>Schema References</h2>
        <p className="code">
          Operation submit body: {docs.endpoints.operationSubmitTemplate.requestBodyShape.required.join(", ")} (required),{" "}
          {docs.endpoints.operationSubmitTemplate.requestBodyShape.optional.join(", ")} (optional)
        </p>
        <p className="code">
          Operation submit response: {docs.endpoints.operationSubmitTemplate.responseSchemaId}
        </p>
        <p className="code">
          Operation poll response: {docs.endpoints.operationResult.responseSchemaId}
        </p>
      </section>

      <section className="card" style={{ marginBottom: 12 }}>
        <h2 style={{ marginTop: 0 }}>Behavior and Recovery</h2>
        <p>
          Approval wait timeout: <strong>{docs.behaviors.approvals.manualModeTimeoutSeconds}s</strong>
        </p>
        <ul>
          {docs.behaviors.approvals.notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
        <ul>
          {docs.behaviors.schemaRefresh.notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
        <ul>
          {docs.behaviors.routeSelection.notes.map((note) => (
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
                {api.operations.map((operation) => (
                  <div key={`${api.apiSlug}-${operation.operationSlug}`} className="code">
                    <div>
                      <strong>{operation.operationKey}</strong>
                    </div>
                    <div>submitPath={operation.submitPath}</div>
                    <div>
                      {operation.httpMethod} {operation.pathPattern}
                    </div>
                    <div>
                      {operation.operationType} · {operation.defaultApprovalMode} · args={operation.operationArgsSchemaId}
                    </div>
                    <div>
                      reqBody={operation.requestBodySchemaId ?? "none"} query={operation.querySchemaId ?? "none"}
                    </div>
                    <div>response={operation.responseSchemaId}</div>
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

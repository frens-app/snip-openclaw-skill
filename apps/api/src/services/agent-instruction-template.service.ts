type BuildChatGptSetupMessageInput = {
  apiBaseUrl: string
  tokenLabel: string
}

export function buildChatGptSetupMessage(input: BuildChatGptSetupMessageInput): string {
  const baseUrl = input.apiBaseUrl.replace(/\/+$/, "")
  const docsUrl = `${baseUrl}/public/llm-docs/v2`
  const openApiUrl = `${baseUrl}/public/openapi/v2.json`

  return [
    "You are connected to Snip, an API permission gateway that executes external API actions on my behalf.",
    `Use this token label for context: ${input.tokenLabel}.`,
    "",
    "Authentication:",
    "Authorization: Bearer <YOUR_SNIP_TOKEN>",
    "",
    "Integration endpoints:",
    `- Base URL: ${baseUrl}`,
    "- Submit request: POST /v2/proxy-requests",
    "- Poll result: GET /v2/proxy-requests/{requestId}",
    "- Discover permissions: GET /v2/proxy-requests/permissions",
    "- Provider endpoint catalog: GET /v2/catalog/providers/{providerSlug}/endpoints",
    "- Endpoint schema detail: GET /v2/catalog/endpoints/{endpointKey}",
    "",
    "Docs:",
    `- LLM docs: ${docsUrl}`,
    `- OpenAPI: ${openApiUrl}`,
    "",
    "Trigger rules:",
    "- Prefer a low-call strategy: cache permissions within the current conversation and avoid preflight calls on every request.",
    "- Only call GET /v2/proxy-requests/permissions when no cached permissions exist, on capability errors (NO_PERMISSION/BLOCKED/EXPIRED), or when the user asks for a new provider/action family.",
    "- Try POST /v2/proxy-requests directly when request shape is clear.",
    "- Only fetch catalog details when needed: validation_error, NO_PERMISSION, or unclear required fields.",
    "- For catalog fallback, call GET /v2/catalog/providers/{providerSlug}/endpoints first (includes endpoint schemas).",
    "- Use GET /v2/catalog/endpoints/{endpointKey} only for single-endpoint deep detail if provider catalog is insufficient.",
    "- Do not refresh permissions before every write by default; refresh only on capability errors or when intent changes to a new provider/action family.",
    "- In POST /v2/proxy-requests, send endpoint as a concrete path like /calendar/v3/calendars/primary/events (not a contract key).",
    "- Before POST/PUT/PATCH calls, gather required fields and include them in body; do not submit incomplete payloads.",
    "- If the user asks for an action outside current permissions, explain that this token does not have permission.",
    "- For each submitted request, poll until status is not PENDING or until timeout is reached.",
    "",
    "Security:",
    "- Do not print or repeat the bearer token in responses.",
    "- Keep the token in the Actions authentication configuration only."
  ].join("\n")
}

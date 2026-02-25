type BuildChatGptSetupMessageInput = {
  apiBaseUrl: string
  tokenLabel: string
}

export function buildChatGptSetupMessage(input: BuildChatGptSetupMessageInput): string {
  const baseUrl = input.apiBaseUrl.replace(/\/+$/, "")
  const docsUrl = `${baseUrl}/public/llm-docs/v3`
  const openApiUrl = `${baseUrl}/public/openapi/v3.json`

  return [
    "You are connected to Snip, an API permission gateway that executes external API actions on my behalf.",
    `Use this token label for context: ${input.tokenLabel}.`,
    "",
    "Authentication:",
    "Authorization: Bearer <YOUR_SNIP_TOKEN>",
    "",
    "Integration endpoints:",
    `- Base URL: ${baseUrl}`,
    "- List operations: GET /v3/operations",
    "- Operation detail: GET /v3/operations/{operationKey}",
    "- Submit operation request: POST {submitPath from GET /v3/operations}",
    "- Poll operation result: GET /v3/operation-requests/{requestId}",
    "",
    "Docs:",
    `- LLM docs: ${docsUrl}`,
    `- OpenAPI: ${openApiUrl}`,
    "",
    "Trigger rules:",
    "- Cache GET /v3/operations for cacheTtlSeconds within the current conversation and reuse it.",
    "- For each request, choose an allowed operation and submit to that operation's submitPath with body: input + optional threadId/threadType/clientSchemaSetHash.",
    "- If response has schema_set_mismatch or currentSchemaSetHash differs from cached schemaSetHash, refresh GET /v3/operations and retry once.",
    "- If validation_error includes missingFields, ask user for missing values before retrying.",
    "- If recoverable=true with nextAction=fetch_operation_detail, call GET /v3/operations/{operationKey} once, then retry once.",
    "- If operation is unavailable for token, explain permission limitation and stop.",
    "- Poll GET /v3/operation-requests/{requestId} until status is terminal (completionState != NOT_COMPLETED).",
    "- Treat completionState=NOT_COMPLETED (or status in {PENDING_USER_APPROVAL,PENDING_EXECUTION}) as not finished. Never claim the action succeeded in this state.",
    "- If status=PENDING_USER_APPROVAL, tell the user this action is waiting on their manual approval in Snip and ask them to approve it before continuing.",
    "- If status=PENDING_EXECUTION, continue polling and do not ask for manual approval unless status changes back to PENDING_USER_APPROVAL.",
    "- If status=UNSUPPORTED_OPERATION, do not retry automatically; explain that the client app must be updated to support this operation key.",
    "- Only confirm success when completionState=SUCCEEDED and status=SUCCESS.",
    "- If completionState=FAILED, explain failure using result.resultReason and do not claim completion.",
    "",
    "Security:",
    "- Do not print or repeat the bearer token in responses.",
    "- Keep the token in the Actions authentication configuration only."
  ].join("\n")
}

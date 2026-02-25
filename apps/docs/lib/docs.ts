export type LlmDocsV3 = {
  name: string
  version: string
  description: string
  apiBaseUrl: string
  endpoints: {
    operations: {
      method: string
      path: string
      description: string
    }
    operationDetail: {
      method: string
      path: string
      description: string
    }
    operationSubmitTemplate: {
      method: string
      pathTemplate: string
      requestBodyShape: {
        required: string[]
        optional: string[]
      }
      description: string
      responseSchemaId: string
    }
    operationResult: {
      method: string
      path: string
      responseSchemaId: string
    }
    openApi: {
      method: string
      path: string
    }
  }
  behaviors: {
    approvals: {
      manualModeTimeoutSeconds: number
      notes: string[]
    }
    schemaRefresh: {
      notes: string[]
    }
    routeSelection: {
      notes: string[]
    }
  }
  supportedApis: {
    apiName: string
    apiSlug: string
    baseUrl: string
    iconUrl?: string | null
    defaultExecutionLocation: string
    defaultAuthorityMode: string
    operations: {
      operationKey: string
      operationSlug: string
      httpMethod: string
      pathPattern: string
      operationType: string
      defaultApprovalMode: string
      validApprovalModes: string[]
      executionLocation: string
      authorityMode: string
      description: string
      requestBodySchemaId: string | null
      querySchemaId: string | null
      pathParamsSchemaId: string | null
      operationArgsSchemaId: string
      responseSchemaId: string
      submitPath: string
    }[]
  }[]
}

const fallbackApiBaseUrl = "http://localhost:3001"

export async function fetchLlmDocsV3(): Promise<LlmDocsV3> {
  const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? fallbackApiBaseUrl
  const response = await fetch(`${apiBaseUrl}/public/llm-docs/v3`, {
    cache: "no-store"
  })

  if (!response.ok) {
    throw new Error(`Failed to load docs v3 (${response.status})`)
  }

  return (await response.json()) as LlmDocsV3
}

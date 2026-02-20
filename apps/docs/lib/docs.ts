export type LlmDocs = {
  name: string
  version: string
  description: string
  apiBaseUrl: string
  endpoints: {
    proxySubmit: {
      method: string
      path: string
    }
    proxyResult: {
      method: string
      path: string
    }
    permissions: {
      method: string
      path: string
      description: string
    }
  }
  behaviors: {
    approvals: {
      manualModeTimeoutSeconds: number
      notes: string[]
    }
    resultCodes: string[]
  }
  supportedApis: {
    apiName: string
    apiSlug: string
    baseUrl: string
    endpoints: {
      endpointSlug: string
      httpMethod?: string | null
      method: string
      pathPattern: string
      operationType?: string
      dangerLevel: string
      defaultApprovalMode: string
      description: string | null
    }[]
  }[]
}

export type LlmDocsV2 = {
  name: string
  version: string
  description: string
  apiBaseUrl: string
  endpoints: {
    proxySubmit: {
      method: string
      path: string
      requestSchemaId: string
      responseSchemaId: string
    }
    proxyResult: {
      method: string
      path: string
      responseSchemaId: string
    }
    permissions: {
      method: string
      path: string
      responseSchemaId: string
      description: string
    }
    catalogProviderEndpoints: {
      method: string
      path: string
      description: string
    }
    catalogEndpointDetail: {
      method: string
      path: string
      description: string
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
  }
  supportedApis: {
    apiName: string
    apiSlug: string
    baseUrl: string
    iconUrl?: string | null
    defaultExecutionLocation: string
    defaultAuthorityMode: string
    endpoints: {
      endpointSlug: string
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
      responseSchemaId: string
    }[]
  }[]
}

const fallbackApiBaseUrl = "http://localhost:3001"

export async function fetchLlmDocs(): Promise<LlmDocs> {
  const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? fallbackApiBaseUrl
  const response = await fetch(`${apiBaseUrl}/public/llm-docs/v1`, {
    cache: "no-store"
  })

  if (!response.ok) {
    throw new Error(`Failed to load docs (${response.status})`)
  }

  return (await response.json()) as LlmDocs
}

export async function fetchLlmDocsV2(): Promise<LlmDocsV2> {
  const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? fallbackApiBaseUrl
  const response = await fetch(`${apiBaseUrl}/public/llm-docs/v2`, {
    cache: "no-store"
  })

  if (!response.ok) {
    throw new Error(`Failed to load docs v2 (${response.status})`)
  }

  return (await response.json()) as LlmDocsV2
}

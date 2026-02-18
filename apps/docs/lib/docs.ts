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

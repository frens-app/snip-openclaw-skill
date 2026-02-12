export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? "http://localhost:3001"

export class ApiError extends Error {
  status: number
  payload: unknown

  constructor(message: string, status: number, payload: unknown) {
    super(message)
    this.name = "ApiError"
    this.status = status
    this.payload = payload
  }
}

type FetchOptions = Omit<RequestInit, "body"> & {
  body?: Record<string, unknown> | null
  token?: string | null
}

export async function apiFetch<T>(path: string, options: FetchOptions = {}): Promise<T> {
  const { body, token, headers, ...rest } = options
  const hasBody = body !== undefined && body !== null

  const response = await fetch(`${API_URL}${path}`, {
    ...rest,
    headers: {
      ...(hasBody ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(headers ?? {})
    },
    body: hasBody ? JSON.stringify(body) : undefined
  })

  const text = await response.text()
  const payload = text ? safelyParseJson(text) : null

  if (!response.ok) {
    throw new ApiError(
      typeof payload === "object" && payload && "message" in payload
        ? String((payload as { message?: string }).message)
        : `Request failed with status ${response.status}`,
      response.status,
      payload
    )
  }

  return payload as T
}

function safelyParseJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

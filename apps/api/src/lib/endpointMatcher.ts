import type { ApiEndpoint } from "@snip/db"

function normalizePath(path: string): string {
  if (!path.startsWith("/")) {
    return `/${path}`
  }
  return path.length > 1 ? path.replace(/\/+$/, "") : path
}

export function pathPatternToRegex(pathPattern: string): RegExp {
  const normalized = normalizePath(pathPattern)
  const escaped = normalized
    .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    .replace(/\\\{[^/]+\\\}/g, "[^/]+")

  return new RegExp(`^${escaped}$`)
}

export function matchesPath(pathPattern: string, requestPath: string): boolean {
  const regex = pathPatternToRegex(pathPattern)
  return regex.test(normalizePath(requestPath))
}

export function matchEndpoint(
  endpoints: ApiEndpoint[],
  requestPath: string,
  httpMethod?: string | null
): ApiEndpoint | null {
  const requestMethod = httpMethod?.toUpperCase()

  for (const endpoint of endpoints) {
    if (requestMethod && endpoint.httpMethod?.toUpperCase() !== requestMethod) {
      continue
    }
    if (matchesPath(endpoint.pathPattern, requestPath)) {
      return endpoint
    }
  }

  return null
}

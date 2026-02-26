export type PublicUrlConfig = {
  publicApiBaseUrl: string
  publicWebBaseUrl: string
  publicDocsBaseUrl: string
  publicAppLinkHosts: string[]
}

export function normalizeBaseUrl(name: string, value: string): string {
  const trimmed = value.trim().replace(/\/+$/, "")
  if (!/^https?:\/\/[^/]+$/.test(trimmed)) {
    throw new Error(`${name} must be an absolute http(s) origin without a path`)
  }
  return trimmed
}

function hostFromBaseUrl(baseUrl: string): string {
  return new URL(baseUrl).host.toLowerCase()
}

function parseHostList(input: string | undefined, fallbackHost: string): string[] {
  const normalized = (input ?? "")
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean)

  if (!normalized.length) {
    return [fallbackHost]
  }

  for (const host of normalized) {
    if (!/^[a-z0-9.-]+(?::\d+)?$/.test(host)) {
      throw new Error(`PUBLIC_APP_LINK_HOSTS contains an invalid host: ${host}`)
    }
  }

  return [...new Set(normalized)]
}

export function deriveNgrokDomains(baseDomain: string): { api: string; docs: string; web: string } {
  const baseSubdomain = baseDomain.split(".")[0] ?? ""
  const baseZone = baseDomain.includes(".") ? baseDomain.slice(baseDomain.indexOf(".") + 1) : ""

  if (baseSubdomain && baseZone) {
    return {
      api: `api-${baseSubdomain}.${baseZone}`,
      docs: `docs-${baseSubdomain}.${baseZone}`,
      web: `web-${baseSubdomain}.${baseZone}`
    }
  }

  return {
    api: `api.${baseDomain}`,
    docs: `docs.${baseDomain}`,
    web: `web.${baseDomain}`
  }
}

function deriveDevPublicBaseUrls(env: NodeJS.ProcessEnv): { api: string; web: string; docs: string } | null {
  const devNgrokDomain = env.DEV_NGROK_DOMAIN?.trim()
  if (!devNgrokDomain) {
    return null
  }

  const derivedDomains = deriveNgrokDomains(devNgrokDomain)
  const apiDomain = env.DEV_API_NGROK_DOMAIN?.trim() || derivedDomains.api
  const docsDomain = env.DEV_DOCS_NGROK_DOMAIN?.trim() || derivedDomains.docs
  const webDomain = env.DEV_WEB_NGROK_DOMAIN?.trim() || derivedDomains.web

  return {
    api: `https://${apiDomain}`,
    web: `https://${webDomain}`,
    docs: `https://${docsDomain}`
  }
}

export function resolvePublicUrlConfig(env: NodeJS.ProcessEnv): PublicUrlConfig {
  const derivedDevPublicBaseUrls = deriveDevPublicBaseUrls(env)
  const publicApiBaseUrl = normalizeBaseUrl(
    "PUBLIC_API_BASE_URL",
    env.PUBLIC_API_BASE_URL?.trim() || env.API_BASE_URL?.trim() || derivedDevPublicBaseUrls?.api || "http://localhost:3001"
  )
  const publicWebBaseUrl = normalizeBaseUrl(
    "PUBLIC_WEB_BASE_URL",
    env.PUBLIC_WEB_BASE_URL?.trim() || derivedDevPublicBaseUrls?.web || publicApiBaseUrl
  )
  const publicDocsBaseUrl = normalizeBaseUrl(
    "PUBLIC_DOCS_BASE_URL",
    env.PUBLIC_DOCS_BASE_URL?.trim() || derivedDevPublicBaseUrls?.docs || publicApiBaseUrl
  )
  const publicAppLinkHosts = parseHostList(env.PUBLIC_APP_LINK_HOSTS, hostFromBaseUrl(publicWebBaseUrl))

  return {
    publicApiBaseUrl,
    publicWebBaseUrl,
    publicDocsBaseUrl,
    publicAppLinkHosts
  }
}

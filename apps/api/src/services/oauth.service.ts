import type { Api } from "@snip/db"
import { config } from "../config.js"

interface OAuthConfig {
  authUrl: string
  tokenUrl: string
  scopes: string[]
}

interface TokenResponse {
  access_token: string
  refresh_token?: string
  expires_in?: number
  scope?: string
  token_type?: string
}

export class OAuthTokenExchangeError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly responseText: string
  ) {
    super(message)
    this.name = "OAuthTokenExchangeError"
  }
}

function getProviderConfig(api: Api): OAuthConfig {
  const oauthConfig = api.oauthConfig as OAuthConfig | null
  if (!oauthConfig?.authUrl || !oauthConfig?.tokenUrl) {
    throw new Error(`Invalid OAuth config for API ${api.slug}`)
  }
  return oauthConfig
}

function providerClientConfig(apiSlug: string): { clientId: string; clientSecret: string } {
  if (apiSlug.startsWith("google")) {
    if (!config.googleClientId || !config.googleClientSecret) {
      throw new Error("Missing Google OAuth credentials")
    }
    return {
      clientId: config.googleClientId,
      clientSecret: config.googleClientSecret
    }
  }

  throw new Error(`Unsupported OAuth provider: ${apiSlug}`)
}

export function buildAuthorizationUrl(api: Api, state: string): string {
  const oauth = getProviderConfig(api)
  const { clientId } = providerClientConfig(api.slug)

  const redirectUri = `${config.apiBaseUrl}/connections/callback`
  const url = new URL(oauth.authUrl)

  url.searchParams.set("client_id", clientId)
  url.searchParams.set("redirect_uri", redirectUri)
  url.searchParams.set("response_type", "code")
  url.searchParams.set("scope", oauth.scopes.join(" "))
  url.searchParams.set("state", state)

  if (api.slug.startsWith("google")) {
    url.searchParams.set("access_type", "offline")
    url.searchParams.set("prompt", "consent")
  }

  return url.toString()
}

export async function exchangeCodeForTokens(api: Api, code: string): Promise<TokenResponse> {
  const oauth = getProviderConfig(api)
  const { clientId, clientSecret } = providerClientConfig(api.slug)
  const redirectUri = `${config.apiBaseUrl}/connections/callback`

  const payload = new URLSearchParams({
    code,
    client_id: clientId,
    client_secret: clientSecret,
    redirect_uri: redirectUri,
    grant_type: "authorization_code"
  })

  const response = await fetch(oauth.tokenUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded"
    },
    body: payload.toString()
  })

  if (!response.ok) {
    const text = await response.text()
    throw new OAuthTokenExchangeError(`Token exchange failed (${response.status})`, response.status, text)
  }

  return (await response.json()) as TokenResponse
}

export async function refreshAccessToken(api: Api, refreshToken: string): Promise<TokenResponse> {
  const oauth = getProviderConfig(api)
  const { clientId, clientSecret } = providerClientConfig(api.slug)

  const payload = new URLSearchParams({
    refresh_token: refreshToken,
    client_id: clientId,
    client_secret: clientSecret,
    grant_type: "refresh_token"
  })

  const response = await fetch(oauth.tokenUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded"
    },
    body: payload.toString()
  })

  if (!response.ok) {
    const text = await response.text()
    throw new OAuthTokenExchangeError(
      `Refresh token exchange failed (${response.status})`,
      response.status,
      text
    )
  }

  return (await response.json()) as TokenResponse
}

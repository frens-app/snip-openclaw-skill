import type { Api } from "@snip/db"
import { config } from "../../config.js"

interface OAuthConfig {
  authUrl: string
  tokenUrl: string
  scopes: string[]
}

export interface GoogleTokenResponse {
  access_token: string
  refresh_token?: string
  expires_in?: number
  scope?: string
  token_type?: string
  id_token?: string
}

export class GoogleOAuthError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly responseText: string
  ) {
    super(message)
    this.name = "GoogleOAuthError"
  }
}

function parseJwtPayload(token: string): Record<string, unknown> | null {
  try {
    const [, payload] = token.split(".")
    if (!payload) {
      return null
    }
    const decoded = Buffer.from(payload, "base64url").toString("utf8")
    return JSON.parse(decoded) as Record<string, unknown>
  } catch {
    return null
  }
}

function pickGoogleExternalAccountRef(value: {
  email?: unknown
  sub?: unknown
  user_id?: unknown
}): string | null {
  if (typeof value.email === "string" && value.email.trim()) {
    return value.email.trim().toLowerCase()
  }
  if (typeof value.sub === "string" && value.sub.trim()) {
    return value.sub.trim()
  }
  if (typeof value.user_id === "string" && value.user_id.trim()) {
    return value.user_id.trim()
  }
  return null
}

function getProviderConfig(api: Api): OAuthConfig {
  const oauthConfig = api.oauthConfig as OAuthConfig | null
  if (!oauthConfig?.authUrl || !oauthConfig?.tokenUrl) {
    throw new Error(`Invalid OAuth config for API ${api.slug}`)
  }
  return oauthConfig
}

function getGoogleClientConfig(): { clientId: string; clientSecret: string } {
  if (!config.googleClientId || !config.googleClientSecret) {
    throw new Error("Missing Google OAuth credentials")
  }

  return {
    clientId: config.googleClientId,
    clientSecret: config.googleClientSecret
  }
}

function requireGoogleApi(api: Api) {
  if (!api.slug.startsWith("google")) {
    throw new Error(`Unsupported OAuth provider for Google client: ${api.slug}`)
  }
}

function getGoogleRedirectUri(): string {
  const redirectUri = `${config.apiBaseUrl}/connections/callback`
  const parsed = new URL(redirectUri)
  const isLocalhost = parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1"
  if (parsed.protocol !== "https:" && !isLocalhost) {
    throw new Error("Google OAuth redirect URI must be https:// (except localhost)")
  }
  return redirectUri
}

async function postOAuthForm(
  tokenUrl: string,
  payload: URLSearchParams,
  errorLabel: string
): Promise<GoogleTokenResponse> {
  const response = await fetch(tokenUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded"
    },
    body: payload.toString()
  })

  if (!response.ok) {
    const text = await response.text()
    throw new GoogleOAuthError(`${errorLabel} (${response.status})`, response.status, text)
  }

  return (await response.json()) as GoogleTokenResponse
}

export function buildGoogleAuthorizationUrl(
  api: Api,
  state: string,
  options?: {
    forceConsentPrompt?: boolean
  }
): string {
  requireGoogleApi(api)
  const oauth = getProviderConfig(api)
  const { clientId } = getGoogleClientConfig()
  const redirectUri = getGoogleRedirectUri()
  const url = new URL(oauth.authUrl)

  url.searchParams.set("client_id", clientId)
  url.searchParams.set("redirect_uri", redirectUri)
  url.searchParams.set("response_type", "code")
  url.searchParams.set("scope", oauth.scopes.join(" "))
  url.searchParams.set("state", state)
  url.searchParams.set("access_type", "offline")
  url.searchParams.set("include_granted_scopes", "true")

  if (options?.forceConsentPrompt) {
    // Google can omit refresh_token unless consent is explicitly prompted.
    url.searchParams.set("prompt", "consent")
  }

  return url.toString()
}

export async function exchangeGoogleCodeForTokens(api: Api, code: string): Promise<GoogleTokenResponse> {
  requireGoogleApi(api)
  const oauth = getProviderConfig(api)
  const { clientId, clientSecret } = getGoogleClientConfig()
  const redirectUri = getGoogleRedirectUri()

  const payload = new URLSearchParams({
    code,
    client_id: clientId,
    client_secret: clientSecret,
    redirect_uri: redirectUri,
    grant_type: "authorization_code"
  })

  return postOAuthForm(oauth.tokenUrl, payload, "Token exchange failed")
}

export async function refreshGoogleAccessToken(
  api: Api,
  refreshToken: string
): Promise<GoogleTokenResponse> {
  requireGoogleApi(api)
  const oauth = getProviderConfig(api)
  const { clientId, clientSecret } = getGoogleClientConfig()

  const payload = new URLSearchParams({
    refresh_token: refreshToken,
    client_id: clientId,
    client_secret: clientSecret,
    grant_type: "refresh_token"
  })

  return postOAuthForm(oauth.tokenUrl, payload, "Refresh token exchange failed")
}

export async function revokeGoogleToken(token: string): Promise<void> {
  const response = await fetch("https://oauth2.googleapis.com/revoke", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded"
    },
    body: new URLSearchParams({ token }).toString()
  })

  if (!response.ok) {
    const text = await response.text()
    throw new GoogleOAuthError(`Google token revoke failed (${response.status})`, response.status, text)
  }
}

export function extractGoogleExternalAccountRefFromIdToken(idToken?: string): string | null {
  if (!idToken) {
    return null
  }

  const payload = parseJwtPayload(idToken)
  if (!payload) {
    return null
  }

  return pickGoogleExternalAccountRef(payload)
}

export async function fetchGoogleExternalAccountRefFromAccessToken(
  accessToken: string
): Promise<string | null> {
  try {
    const userInfoResponse = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      method: "GET",
      headers: {
        Authorization: `Bearer ${accessToken}`
      }
    })

    if (userInfoResponse.ok) {
      const userInfo = (await userInfoResponse.json()) as {
        sub?: unknown
        email?: unknown
      }
      const ref = pickGoogleExternalAccountRef(userInfo)
      if (ref) {
        return ref
      }
    }
  } catch {
    // Best effort only.
  }

  try {
    const tokenInfoV3Response = await fetch(
      `https://www.googleapis.com/oauth2/v3/tokeninfo?access_token=${encodeURIComponent(accessToken)}`
    )

    if (tokenInfoV3Response.ok) {
      const tokenInfo = (await tokenInfoV3Response.json()) as {
        sub?: unknown
        email?: unknown
        user_id?: unknown
      }
      const ref = pickGoogleExternalAccountRef(tokenInfo)
      if (ref) {
        return ref
      }
    }
  } catch {
    // Best effort only.
  }

  try {
    const tokenInfoV1Response = await fetch(
      `https://www.googleapis.com/oauth2/v1/tokeninfo?access_token=${encodeURIComponent(accessToken)}`
    )

    if (!tokenInfoV1Response.ok) {
      return null
    }

    const tokenInfo = (await tokenInfoV1Response.json()) as {
      user_id?: unknown
      email?: unknown
    }
    return pickGoogleExternalAccountRef(tokenInfo)
  } catch {
    return null
  }
}

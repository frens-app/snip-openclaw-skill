import type { Api } from "@snip/db"
import {
  buildGoogleAuthorizationUrl,
  exchangeGoogleCodeForTokens,
  extractGoogleExternalAccountRefFromIdToken,
  fetchGoogleExternalAccountRefFromAccessToken,
  GoogleOAuthError,
  refreshGoogleAccessToken,
  revokeGoogleToken
} from "./google/google-oauth-client.js"

export class OAuthTokenExchangeError extends GoogleOAuthError {}

export function buildAuthorizationUrl(
  api: Api,
  state: string,
  options?: {
    forceConsentPrompt?: boolean
  }
): string {
  return buildGoogleAuthorizationUrl(api, state, options)
}

export async function exchangeCodeForTokens(api: Api, code: string) {
  try {
    return await exchangeGoogleCodeForTokens(api, code)
  } catch (error) {
    if (error instanceof GoogleOAuthError) {
      throw new OAuthTokenExchangeError(error.message, error.status, error.responseText)
    }
    throw error
  }
}

export async function refreshAccessToken(api: Api, refreshToken: string) {
  try {
    return await refreshGoogleAccessToken(api, refreshToken)
  } catch (error) {
    if (error instanceof GoogleOAuthError) {
      throw new OAuthTokenExchangeError(error.message, error.status, error.responseText)
    }
    throw error
  }
}

export {
  extractGoogleExternalAccountRefFromIdToken,
  fetchGoogleExternalAccountRefFromAccessToken,
  revokeGoogleToken
}

import { createRemoteJWKSet, jwtVerify } from "jose"
import { config } from "../config.js"

const googleJwks = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"))
const appleJwks = createRemoteJWKSet(new URL("https://appleid.apple.com/auth/keys"))
const authDebugEnabled = process.env.AUTH_DEBUG === "true"

export type VerifiedIdentity = {
  subject: string
  email?: string
  emailVerified?: boolean
  name?: string
  nonce?: string
}

function requireAudience(audiences: string[], provider: "Google" | "Apple") {
  if (authDebugEnabled) {
    console.warn(`[auth-debug][${provider}] configured audiences`, audiences)
  }
  if (!audiences.length) {
    throw new Error(`${provider} auth audience is not configured`)
  }
}

function parseUnverifiedJwtClaims(token: string): Record<string, unknown> | null {
  try {
    const [, payload] = token.split(".")
    if (!payload) {
      return null
    }
    const json = Buffer.from(payload, "base64url").toString("utf8")
    return JSON.parse(json) as Record<string, unknown>
  } catch {
    return null
  }
}

export async function verifyGoogleIdToken(idToken: string): Promise<VerifiedIdentity> {
  requireAudience(config.googleAuthClientIds, "Google")
  if (authDebugEnabled) {
    const claims = parseUnverifiedJwtClaims(idToken)
    console.warn("[auth-debug][Google] incoming token claims", {
      iss: claims?.iss,
      aud: claims?.aud,
      azp: claims?.azp,
      email: claims?.email
    })
  }

  const { payload } = await jwtVerify(idToken, googleJwks, {
    issuer: ["https://accounts.google.com", "accounts.google.com"],
    audience: config.googleAuthClientIds
  })

  return {
    subject: String(payload.sub),
    ...(typeof payload.email === "string" ? { email: payload.email.toLowerCase() } : {}),
    emailVerified: Boolean(payload.email_verified),
    ...(typeof payload.name === "string" ? { name: payload.name } : {})
  }
}

export async function verifyAppleIdToken(idToken: string): Promise<VerifiedIdentity> {
  requireAudience(config.appleAuthClientIds, "Apple")
  if (authDebugEnabled) {
    const claims = parseUnverifiedJwtClaims(idToken)
    console.warn("[auth-debug][Apple] incoming token claims", {
      iss: claims?.iss,
      aud: claims?.aud,
      email: claims?.email
    })
  }

  const { payload } = await jwtVerify(idToken, appleJwks, {
    issuer: "https://appleid.apple.com",
    audience: config.appleAuthClientIds
  })

  return {
    subject: String(payload.sub),
    ...(typeof payload.email === "string" ? { email: payload.email.toLowerCase() } : {}),
    emailVerified: payload.email_verified === "true" || payload.email_verified === true,
    ...(typeof payload.nonce === "string" ? { nonce: payload.nonce } : {})
  }
}

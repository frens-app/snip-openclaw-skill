import { config as loadDotenv } from "dotenv"

loadDotenv({ path: ".env.local" })
loadDotenv({ path: ".env" })

export interface AppConfig {
  port: number
  host: string
  databaseUrl: string
  encryptionKey: string
  sessionSecret: string
  apiBaseUrl: string
  mobileRedirectUri: string
  googleClientId: string | undefined
  googleClientSecret: string | undefined
  appleClientId: string | undefined
  spotifyClientId: string | undefined
  spotifyClientSecret: string | undefined
  googleAuthClientIds: string[]
  appleAuthClientIds: string[]
}

function getEnv(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback
  if (!value) {
    throw new Error(`Missing required env var: ${name}`)
  }
  return value
}

export const config: AppConfig = {
  port: Number(process.env.PORT ?? 3001),
  host: process.env.HOST ?? "0.0.0.0",
  databaseUrl: getEnv("DATABASE_URL", "postgresql://postgres:postgres@localhost:5432/snip"),
  encryptionKey: getEnv(
    "ENCRYPTION_KEY",
    "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
  ),
  sessionSecret: getEnv("SESSION_SECRET", "dev-only-session-secret"),
  apiBaseUrl: getEnv("API_BASE_URL", "http://localhost:3001"),
  mobileRedirectUri: getEnv("MOBILE_REDIRECT_URI", "snip://oauth/callback"),
  googleClientId: process.env.GOOGLE_CLIENT_ID,
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET,
  appleClientId: process.env.APPLE_CLIENT_ID,
  spotifyClientId: process.env.SPOTIFY_CLIENT_ID,
  spotifyClientSecret: process.env.SPOTIFY_CLIENT_SECRET,
  googleAuthClientIds: (process.env.GOOGLE_AUTH_CLIENT_IDS ?? process.env.GOOGLE_CLIENT_ID ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean),
  appleAuthClientIds: (process.env.APPLE_AUTH_CLIENT_IDS ?? process.env.APPLE_CLIENT_ID ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
}

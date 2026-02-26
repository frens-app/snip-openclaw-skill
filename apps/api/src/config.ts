import { config as loadDotenv } from "dotenv"
import { resolvePublicUrlConfig } from "./public-url-config.js"

loadDotenv({ path: ".env" })
loadDotenv({ path: ".env.public.local" })
loadDotenv({ path: ".env.local", override: true })

export interface AppConfig {
  port: number
  host: string
  databaseUrl: string
  encryptionKey: string
  deviceGrantEncryptionKey: string
  accessTokenSecret: string
  refreshTokenPepper: string
  apiBaseUrl: string
  publicApiBaseUrl: string
  publicWebBaseUrl: string
  publicDocsBaseUrl: string
  publicAppLinkHosts: string[]
  googleClientId: string | undefined
  googleClientSecret: string | undefined
  appleClientId: string | undefined
  googleAuthClientIds: string[]
  appleAuthClientIds: string[]
  apnsTeamId: string | undefined
  apnsKeyId: string | undefined
  apnsBundleId: string | undefined
  apnsPrivateKey: string | undefined
  apnsUseSandbox: boolean
  accessTokenTtlSeconds: number
  refreshTokenTtlSeconds: number
  refreshTokenAbsoluteTtlSeconds: number
  corsAllowedOrigins: string[]
}

function getEnv(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback
  if (!value) {
    throw new Error(`Missing required env var: ${name}`)
  }
  return value
}

function getOptionalEnv(name: string): string | undefined {
  const value = process.env[name]?.trim()
  return value ? value : undefined
}

function parseBoolean(input: string | undefined, fallback: boolean): boolean {
  if (input === undefined) {
    return fallback
  }

  const lowered = input.trim().toLowerCase()
  if (["1", "true", "yes", "on"].includes(lowered)) {
    return true
  }

  if (["0", "false", "no", "off"].includes(lowered)) {
    return false
  }

  return fallback
}

function parsePositiveInt(input: string | undefined, fallback: number): number {
  const parsed = Number(input)
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return fallback
  }

  return Math.floor(parsed)
}

function assertNotInsecureProductionSecret(name: string, value: string, disallowed: string[]) {
  if (process.env.NODE_ENV === "production" && disallowed.includes(value)) {
    throw new Error(`${name} is using an insecure default value in production`)
  }
}

function parseBase64Aes256Key(name: string, value: string): string {
  const decoded = Buffer.from(value, "base64")
  if (decoded.length !== 32) {
    throw new Error(`${name} must be a base64-encoded 32-byte key`)
  }
  return value
}

const encryptionKey = getEnv(
  "ENCRYPTION_KEY",
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
)
const deviceGrantEncryptionKey = process.env.DEVICE_GRANT_ENCRYPTION_KEY?.trim()
  ? parseBase64Aes256Key("DEVICE_GRANT_ENCRYPTION_KEY", process.env.DEVICE_GRANT_ENCRYPTION_KEY.trim())
  : Buffer.from(encryptionKey, "hex").toString("base64")
const accessTokenSecret = getEnv("ACCESS_TOKEN_SECRET", "dev-only-access-token-secret")
const refreshTokenPepper = getEnv("REFRESH_TOKEN_PEPPER", "dev-only-refresh-token-pepper")
const resolvedPublicUrlConfig = resolvePublicUrlConfig(process.env)

assertNotInsecureProductionSecret("ENCRYPTION_KEY", encryptionKey, [
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
])
assertNotInsecureProductionSecret("ACCESS_TOKEN_SECRET", accessTokenSecret, [
  "dev-only-access-token-secret"
])
assertNotInsecureProductionSecret("REFRESH_TOKEN_PEPPER", refreshTokenPepper, [
  "dev-only-refresh-token-pepper"
])

export const config: AppConfig = {
  port: Number(process.env.PORT ?? 3001),
  host: process.env.HOST ?? "0.0.0.0",
  databaseUrl: getEnv("DATABASE_URL", "postgresql://postgres:postgres@localhost:5432/snip"),
  encryptionKey,
  deviceGrantEncryptionKey,
  accessTokenSecret,
  refreshTokenPepper,
  apiBaseUrl: getEnv("API_BASE_URL", "http://localhost:3001"),
  publicApiBaseUrl: resolvedPublicUrlConfig.publicApiBaseUrl,
  publicWebBaseUrl: resolvedPublicUrlConfig.publicWebBaseUrl,
  publicDocsBaseUrl: resolvedPublicUrlConfig.publicDocsBaseUrl,
  publicAppLinkHosts: resolvedPublicUrlConfig.publicAppLinkHosts,
  googleClientId: getOptionalEnv("GOOGLE_CLIENT_ID"),
  googleClientSecret: getOptionalEnv("GOOGLE_CLIENT_SECRET"),
  appleClientId: getOptionalEnv("APPLE_CLIENT_ID"),
  googleAuthClientIds: (process.env.GOOGLE_AUTH_CLIENT_IDS ?? process.env.GOOGLE_CLIENT_ID ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean),
  appleAuthClientIds: (process.env.APPLE_AUTH_CLIENT_IDS ?? process.env.APPLE_CLIENT_ID ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean),
  apnsTeamId: getOptionalEnv("APNS_TEAM_ID"),
  apnsKeyId: getOptionalEnv("APNS_KEY_ID"),
  apnsBundleId: getOptionalEnv("APNS_BUNDLE_ID"),
  apnsPrivateKey: getOptionalEnv("APNS_PRIVATE_KEY"),
  apnsUseSandbox: parseBoolean(process.env.APNS_USE_SANDBOX, process.env.NODE_ENV !== "production"),
  accessTokenTtlSeconds: parsePositiveInt(process.env.ACCESS_TOKEN_TTL_SECONDS, 24 * 60 * 60),
  refreshTokenTtlSeconds: parsePositiveInt(process.env.REFRESH_TOKEN_TTL_SECONDS, 30 * 24 * 60 * 60),
  refreshTokenAbsoluteTtlSeconds: parsePositiveInt(
    process.env.REFRESH_TOKEN_ABSOLUTE_TTL_SECONDS,
    90 * 24 * 60 * 60
  ),
  corsAllowedOrigins: (process.env.CORS_ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
}

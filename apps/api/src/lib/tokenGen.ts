import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto"

export function generateAgentToken(): string {
  return `snip_${randomBytes(48).toString("hex")}`
}

export function hashAgentBearerToken(input: string): string {
  return createHash("sha256").update(input).digest("hex")
}

export function getAgentBearerTokenPrefix(input: string): string {
  return input.slice(0, 12)
}

export function generateRefreshToken(): string {
  return randomBytes(48).toString("base64url")
}

export function generateJti(): string {
  return randomUUID()
}

export function hashRefreshToken(input: string, pepper: string): string {
  return createHmac("sha256", pepper).update(input).digest("hex")
}

export function generateRefreshTokenFamilyId(): string {
  return randomUUID()
}

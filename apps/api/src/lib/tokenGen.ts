import { randomBytes } from "node:crypto"

export function generateAgentToken(): string {
  return `snip_${randomBytes(48).toString("hex")}`
}

export function generateVerificationCode(): string {
  const n = randomBytes(4).readUInt32BE(0) % 1_000_000
  return String(n).padStart(6, "0")
}

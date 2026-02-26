import { createHash, randomBytes } from "node:crypto"

/**
 * Generate a high-entropy device code for polling.
 */
export function generateDeviceCode(): string {
  return randomBytes(48).toString("base64url")
}

/**
 * Hash a device code for storage and lookup.
 */
export function hashDeviceCode(deviceCode: string): string {
  return createHash("sha256").update(deviceCode).digest("hex")
}

/**
 * Generate an 8-digit numeric user code for verification UX.
 */
export function generateUserCode(): string {
  const bytes = randomBytes(4)
  const value = bytes.readUInt32BE(0)
  return String(10_000_000 + (value % 90_000_000))
}

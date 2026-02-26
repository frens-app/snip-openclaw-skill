import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto"

const ALGORITHM = "aes-256-gcm"
const IV_LENGTH = 12
const AUTH_TAG_LENGTH = 16

function assertKey(encryptionKey: Buffer) {
  if (encryptionKey.length !== 32) {
    throw new Error("DEVICE_GRANT_ENCRYPTION_KEY must decode to 32 bytes")
  }
}

/**
 * Encrypt a raw token for temporary storage in pending grants.
 * Encoded as base64(iv + authTag + ciphertext).
 */
export function encryptToken(rawToken: string, encryptionKey: Buffer): string {
  assertKey(encryptionKey)

  const iv = randomBytes(IV_LENGTH)
  const cipher = createCipheriv(ALGORITHM, encryptionKey, iv)
  const ciphertext = Buffer.concat([cipher.update(rawToken, "utf8"), cipher.final()])
  const authTag = cipher.getAuthTag()
  return Buffer.concat([iv, authTag, ciphertext]).toString("base64")
}

/**
 * Decrypt a token from base64(iv + authTag + ciphertext).
 */
export function decryptToken(encoded: string, encryptionKey: Buffer): string {
  assertKey(encryptionKey)

  const payload = Buffer.from(encoded, "base64")
  if (payload.length < IV_LENGTH + AUTH_TAG_LENGTH + 1) {
    throw new Error("Invalid encrypted token payload")
  }

  const iv = payload.subarray(0, IV_LENGTH)
  const authTag = payload.subarray(IV_LENGTH, IV_LENGTH + AUTH_TAG_LENGTH)
  const ciphertext = payload.subarray(IV_LENGTH + AUTH_TAG_LENGTH)

  const decipher = createDecipheriv(ALGORITHM, encryptionKey, iv)
  decipher.setAuthTag(authTag)

  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()])
  return plaintext.toString("utf8")
}

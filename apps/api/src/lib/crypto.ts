import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto"

const ALGORITHM = "aes-256-gcm"
const IV_LENGTH = 12
const AUTH_TAG_LENGTH = 16

export interface EncryptedPayload {
  encrypted: Buffer
  iv: Buffer
}

function getKeyBuffer(hexKey: string): Buffer {
  const key = Buffer.from(hexKey, "hex")
  if (key.length !== 32) {
    throw new Error("ENCRYPTION_KEY must be 32 bytes (64 hex chars)")
  }
  return key
}

export function encryptString(plaintext: string, hexKey: string): EncryptedPayload {
  const key = getKeyBuffer(hexKey)
  const iv = randomBytes(IV_LENGTH)
  const cipher = createCipheriv(ALGORITHM, key, iv)

  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
    cipher.getAuthTag()
  ])

  return { encrypted, iv }
}

export function decryptString(payload: EncryptedPayload, hexKey: string): string {
  const key = getKeyBuffer(hexKey)

  if (payload.encrypted.length < AUTH_TAG_LENGTH) {
    throw new Error("Invalid encrypted payload")
  }

  const ciphertext = payload.encrypted.subarray(0, payload.encrypted.length - AUTH_TAG_LENGTH)
  const authTag = payload.encrypted.subarray(payload.encrypted.length - AUTH_TAG_LENGTH)

  const decipher = createDecipheriv(ALGORITHM, key, payload.iv)
  decipher.setAuthTag(authTag)

  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()])
  return decrypted.toString("utf8")
}

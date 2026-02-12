import { config } from "../config.js"
import { decryptString, encryptString } from "../lib/crypto.js"

export const encryptionService = {
  encrypt(plaintext: string) {
    return encryptString(plaintext, config.encryptionKey)
  },
  decrypt(encrypted: Buffer, iv: Buffer) {
    return decryptString({ encrypted, iv }, config.encryptionKey)
  }
}

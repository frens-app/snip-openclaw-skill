import assert from "node:assert/strict"
import { randomBytes } from "node:crypto"
import test from "node:test"
import { decryptToken, encryptToken } from "./token-encryption.js"

test("encryptToken/decryptToken round-trip", () => {
  const key = randomBytes(32)
  const token = "snip_test_token_value"

  const encrypted = encryptToken(token, key)
  const decrypted = decryptToken(encrypted, key)

  assert.equal(decrypted, token)
})

test("decryptToken fails with wrong key", () => {
  const key = randomBytes(32)
  const wrongKey = randomBytes(32)
  const token = "snip_test_token_value"

  const encrypted = encryptToken(token, key)
  assert.throws(() => decryptToken(encrypted, wrongKey))
})

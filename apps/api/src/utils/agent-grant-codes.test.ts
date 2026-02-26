import assert from "node:assert/strict"
import test from "node:test"
import { generateDeviceCode, generateUserCode, hashDeviceCode } from "./agent-grant-codes.js"

test("generateDeviceCode returns non-empty base64url strings", () => {
  const value = generateDeviceCode()
  assert.ok(value.length > 0)
  assert.match(value, /^[A-Za-z0-9_-]+$/)
})

test("hashDeviceCode is deterministic", () => {
  const input = "sample-device-code"
  assert.equal(hashDeviceCode(input), hashDeviceCode(input))
})

test("generateUserCode returns an 8-digit numeric string", () => {
  const code = generateUserCode()
  assert.match(code, /^\d{8}$/)
})

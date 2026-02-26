import assert from "node:assert/strict"
import test from "node:test"
import { deriveNgrokDomains, resolvePublicUrlConfig } from "./public-url-config.js"

test("deriveNgrokDomains uses dashed hostnames for ngrok base domains", () => {
  assert.deepEqual(deriveNgrokDomains("bli.ngrok.app"), {
    api: "api-bli.ngrok.app",
    docs: "docs-bli.ngrok.app",
    web: "web-bli.ngrok.app"
  })
})

test("resolvePublicUrlConfig prefers explicit PUBLIC_* values", () => {
  const resolved = resolvePublicUrlConfig({
    API_BASE_URL: "http://localhost:3001",
    PUBLIC_API_BASE_URL: "https://api.getsnip.app/",
    PUBLIC_WEB_BASE_URL: "https://getsnip.app",
    PUBLIC_DOCS_BASE_URL: "https://docs.getsnip.app/",
    PUBLIC_APP_LINK_HOSTS: "getsnip.app,web-bli.ngrok.app"
  })

  assert.equal(resolved.publicApiBaseUrl, "https://api.getsnip.app")
  assert.equal(resolved.publicWebBaseUrl, "https://getsnip.app")
  assert.equal(resolved.publicDocsBaseUrl, "https://docs.getsnip.app")
  assert.deepEqual(resolved.publicAppLinkHosts, ["getsnip.app", "web-bli.ngrok.app"])
})

test("resolvePublicUrlConfig falls back to API_BASE_URL when PUBLIC_API_BASE_URL is missing", () => {
  const resolved = resolvePublicUrlConfig({
    API_BASE_URL: "http://localhost:3001",
    PUBLIC_WEB_BASE_URL: "https://getsnip.app"
  })

  assert.equal(resolved.publicApiBaseUrl, "http://localhost:3001")
  assert.equal(resolved.publicWebBaseUrl, "https://getsnip.app")
  assert.equal(resolved.publicDocsBaseUrl, "http://localhost:3001")
  assert.deepEqual(resolved.publicAppLinkHosts, ["getsnip.app"])
})

test("resolvePublicUrlConfig derives per-surface dev URLs from DEV_NGROK_DOMAIN", () => {
  const resolved = resolvePublicUrlConfig({
    DEV_NGROK_DOMAIN: "bli.ngrok.app"
  })

  assert.equal(resolved.publicApiBaseUrl, "https://api-bli.ngrok.app")
  assert.equal(resolved.publicWebBaseUrl, "https://web-bli.ngrok.app")
  assert.equal(resolved.publicDocsBaseUrl, "https://docs-bli.ngrok.app")
  assert.deepEqual(resolved.publicAppLinkHosts, ["web-bli.ngrok.app"])
})

test("resolvePublicUrlConfig validates malformed URLs", () => {
  assert.throws(
    () =>
      resolvePublicUrlConfig({
        PUBLIC_API_BASE_URL: "https://api.getsnip.app/path"
      }),
    /PUBLIC_API_BASE_URL must be an absolute http\(s\) origin without a path/
  )
})

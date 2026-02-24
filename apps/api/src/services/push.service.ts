import { connect as connectHttp2 } from "node:http2"
import { importPKCS8, SignJWT } from "jose"
import { prisma } from "@snip/db"
import type { PushData } from "@snip/shared"
import { config } from "../config.js"

interface PushMessage {
  to: string
  data: PushData
  mode: "alert" | "background"
  title?: string
  body?: string
}

class ApnsRequestError extends Error {
  status: number
  reason: string | null
  deviceToken: string

  constructor(input: { status: number; reason: string | null; deviceToken: string; responseBody: string }) {
    super(`APNS request failed (${input.status}): ${input.responseBody}`)
    this.name = "ApnsRequestError"
    this.status = input.status
    this.reason = input.reason
    this.deviceToken = input.deviceToken
  }
}

let cachedApnsJwt: { token: string; expiresAt: number } | null = null

function normalizePrivateKey(privateKey: string): string {
  return privateKey.includes("\\n") ? privateKey.replace(/\\n/g, "\n") : privateKey
}

async function getApnsJwt(): Promise<string> {
  const nowSeconds = Math.floor(Date.now() / 1000)
  if (cachedApnsJwt && cachedApnsJwt.expiresAt > nowSeconds + 30) {
    return cachedApnsJwt.token
  }

  if (!config.apnsTeamId || !config.apnsKeyId || !config.apnsPrivateKey) {
    throw new Error("Missing APNS configuration. Set APNS_TEAM_ID, APNS_KEY_ID and APNS_PRIVATE_KEY.")
  }

  const privateKey = await importPKCS8(normalizePrivateKey(config.apnsPrivateKey), "ES256")
  const token = await new SignJWT({})
    .setProtectedHeader({
      alg: "ES256",
      kid: config.apnsKeyId
    })
    .setIssuer(config.apnsTeamId)
    .setIssuedAt(nowSeconds)
    .sign(privateKey)

  cachedApnsJwt = {
    token,
    expiresAt: nowSeconds + 50 * 60
  }

  return token
}

async function sendApnsMessage(message: PushMessage): Promise<void> {
  if (!config.apnsBundleId) {
    throw new Error("Missing APNS_BUNDLE_ID")
  }

  const endpoint = config.apnsUseSandbox
    ? "https://api.sandbox.push.apple.com"
    : "https://api.push.apple.com"

  const apnsJwt = await getApnsJwt()
  const client = connectHttp2(endpoint)

  await new Promise<void>((resolve, reject) => {
    client.once("error", reject)

    const req = client.request({
      ":method": "POST",
      ":path": `/3/device/${message.to}`,
      authorization: `bearer ${apnsJwt}`,
      "apns-topic": config.apnsBundleId,
      "apns-push-type": message.mode === "background" ? "background" : "alert",
      "apns-priority": message.mode === "background" ? "5" : "10",
      "content-type": "application/json"
    })

    const payload =
      message.mode === "background"
        ? JSON.stringify({
            aps: {
              "content-available": 1
            },
            data: message.data
          })
        : JSON.stringify({
            aps: {
              alert: {
                title: message.title ?? "",
                body: message.body ?? ""
              },
              sound: "default"
            },
            data: message.data
          })

    let responseStatus = 0
    let responseBody = ""

    req.on("response", (headers) => {
      const status = headers[":status"]
      responseStatus = typeof status === "number" ? status : Number(status ?? 0)
    })

    req.on("data", (chunk) => {
      responseBody += chunk.toString("utf8")
    })

    req.on("end", () => {
      client.close()

      if (responseStatus >= 200 && responseStatus < 300) {
        resolve()
        return
      }

      let reason: string | null = null
      try {
        const parsed = JSON.parse(responseBody) as { reason?: string }
        reason = parsed.reason ?? null
      } catch {
        reason = null
      }

      reject(
        new ApnsRequestError({
          status: responseStatus,
          reason,
          deviceToken: message.to,
          responseBody
        })
      )
    })

    req.on("error", (error) => {
      client.close()
      reject(error)
    })

    req.end(payload)
  })
}

function shouldDeactivateApnsToken(status: number, reason: string | null): boolean {
  if (status === 410) {
    return true
  }

  return reason === "BadDeviceToken" || reason === "Unregistered" || reason === "DeviceTokenNotForTopic"
}

export async function sendPushNotifications(messages: PushMessage[]): Promise<void> {
  if (!messages.length) {
    return
  }

  const failures: string[] = []
  const tokensToDeactivate = new Set<string>()

  await Promise.all(
    messages.map(async (message) => {
      try {
        await sendApnsMessage(message)
      } catch (error) {
        if (error instanceof ApnsRequestError) {
          failures.push(`${error.deviceToken}:${error.reason ?? "unknown_apns_error"}`)
          if (shouldDeactivateApnsToken(error.status, error.reason)) {
            tokensToDeactivate.add(error.deviceToken)
          }
          return
        }
        failures.push(error instanceof Error ? error.message : "unknown_apns_error")
      }
    })
  )

  if (tokensToDeactivate.size) {
    await prisma.userDevice.updateMany({
      where: {
        pushToken: {
          in: Array.from(tokensToDeactivate)
        }
      },
      data: {
        pushProvider: null,
        pushToken: null,
        pushTokenUpdatedAt: null
      }
    })
  }

  if (failures.length) {
    console.warn("[push] APNS delivery failures", {
      failureCount: failures.length,
      failures
    })
  }
}

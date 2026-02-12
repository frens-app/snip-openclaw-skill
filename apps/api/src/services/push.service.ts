import type { ApprovalPushData } from "@snip/shared"

interface PushMessage {
  to: string
  title: string
  body: string
  data: ApprovalPushData
  priority: "high"
  sound: "default"
}

export async function sendPushNotifications(messages: PushMessage[]): Promise<void> {
  if (!messages.length) {
    return
  }

  const response = await fetch("https://exp.host/--/api/v2/push/send", {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(messages)
  })

  if (!response.ok) {
    const text = await response.text()
    throw new Error(`Expo push request failed (${response.status}): ${text}`)
  }
}

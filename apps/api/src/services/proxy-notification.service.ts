import { prisma } from "@snip/db"
import type { PushData } from "@snip/shared"
import { sendPushNotifications } from "./push.service.js"

function fallbackServiceName(endpointPath: string): string {
  const firstSegment = endpointPath.split("/").filter(Boolean)[0]
  if (!firstSegment) {
    return "service"
  }
  return firstSegment.replace(/-/g, " ")
}

async function sendProxyPushToUserDevices(input: {
  userId: string
  title: string
  body: string
  data: PushData
}): Promise<void> {
  const devices = await prisma.userDevice.findMany({
    where: {
      userId: input.userId,
      pushToken: {
        not: null
      }
    },
    select: {
      pushToken: true
    }
  })

  const messages = devices
    .filter((device): device is { pushToken: string } => Boolean(device.pushToken))
    .map((device) => ({
      to: device.pushToken,
      title: input.title,
      body: input.body,
      data: input.data
    }))

  try {
    await sendPushNotifications(messages)
  } catch (error) {
    console.warn("[push] failed to enqueue notifications", {
      userId: input.userId,
      error: error instanceof Error ? error.message : "unknown_push_error"
    })
  }
}

export function resolveServiceName(apiName: string | null | undefined, endpointPath: string): string {
  const normalizedApiName = apiName?.trim()
  if (normalizedApiName) {
    return normalizedApiName
  }
  return fallbackServiceName(endpointPath)
}

export async function sendAutoProxyInfoNotification(input: {
  userId: string
  requestId: string
  agentLabel: string
  action: string
  serviceName: string
}): Promise<void> {
  await sendProxyPushToUserDevices({
    userId: input.userId,
    title: `${input.agentLabel} accessed ${input.serviceName}`,
    body: input.action,
    data: {
      type: "proxy_request_info",
      requestId: input.requestId,
      agent: input.agentLabel,
      action: input.action,
      service: input.serviceName
    }
  })
}

export async function sendManualProxyApprovalNotification(input: {
  userId: string
  requestId: string
  approvalRequestId: string
  agentLabel: string
  action: string
  actionSummary: string
  serviceName: string
}): Promise<void> {
  await sendProxyPushToUserDevices({
    userId: input.userId,
    title: `${input.agentLabel} wants to access ${input.serviceName}`,
    body: "Open to respond",
    data: {
      type: "proxy_request_approval",
      requestId: input.requestId,
      approvalRequestId: input.approvalRequestId,
      action: input.action,
      agent: input.agentLabel,
      service: input.serviceName,
      summary: input.actionSummary
    }
  })
}

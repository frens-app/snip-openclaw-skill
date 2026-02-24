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
  data: PushData
  mode: "alert" | "background"
  title?: string
  body?: string
  targetUserDeviceId?: string
}): Promise<void> {
  const requestId = input.data.requestId
  const devices = await prisma.userDevice.findMany({
    where: {
      userId: input.userId,
      ...(input.targetUserDeviceId ? { id: input.targetUserDeviceId } : {}),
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
      data: input.data,
      mode: input.mode,
      ...(input.mode === "alert"
        ? {
            title: input.title ?? "",
            body: input.body ?? ""
          }
        : {})
    }))

  if (input.data.type === "proxy_request_execute") {
    console.warn("[proxy-debug]", "auto execution push prepared", {
      requestId,
      stage: input.data.stage,
      mode: input.mode,
      userId: input.userId,
      targetUserDeviceId: input.targetUserDeviceId ?? null,
      matchedDeviceCount: messages.length
    })
  }

  try {
    await sendPushNotifications(messages)
    if (input.data.type === "proxy_request_execute") {
      console.warn("[proxy-debug]", "auto execution push dispatched", {
        requestId,
        stage: input.data.stage,
        mode: input.mode,
        userId: input.userId,
        targetUserDeviceId: input.targetUserDeviceId ?? null,
        sentCount: messages.length
      })
    }
  } catch (error) {
    console.warn("[push] failed to enqueue notifications", {
      userId: input.userId,
      requestId,
      pushType: input.data.type,
      mode: input.mode,
      targetUserDeviceId: input.targetUserDeviceId ?? null,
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
    mode: "alert",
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
    mode: "alert",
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

export async function sendAutoProxyExecutionNotification(input: {
  userId: string
  targetUserDeviceId: string
  requestId: string
  agentLabel: string
  action: string
  serviceName: string
  stage: "silent" | "fallback"
}): Promise<void> {
  await sendProxyPushToUserDevices({
    userId: input.userId,
    targetUserDeviceId: input.targetUserDeviceId,
    mode: input.stage === "silent" ? "background" : "alert",
    ...(input.stage === "fallback"
      ? {
          title: `${input.agentLabel} needs Snip to finish ${input.serviceName}`,
          body: "Tap to open Snip and complete this request"
        }
      : {}),
    data: {
      type: "proxy_request_execute",
      requestId: input.requestId,
      action: input.action,
      agent: input.agentLabel,
      service: input.serviceName,
      stage: input.stage
    }
  })
}

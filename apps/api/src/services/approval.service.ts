import { prisma, ApprovalStatus } from "@snip/db"
import { sendPushNotifications } from "./push.service.js"

const DEFAULT_TIMEOUT_MS = 90_000
const POLL_INTERVAL_MS = 500

export interface CreateApprovalInput {
  proxiedRequestId: string
  userId: string
  agentLabel: string
  endpointSlug: string
  actionSummary: string
  timeoutMs?: number
}

export async function createApprovalRequest(input: CreateApprovalInput) {
  const timeoutMs = input.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const expiresAt = new Date(Date.now() + timeoutMs)

  const approvalRequest = await prisma.approvalRequest.create({
    data: {
      proxiedRequestId: input.proxiedRequestId,
      userId: input.userId,
      actionSummary: input.actionSummary,
      expiresAt,
      status: "PENDING"
    }
  })

  const devices = await prisma.device.findMany({
    where: {
      userId: input.userId,
      expoPushToken: {
        not: null
      }
    }
  })

  await sendPushNotifications(
    devices
      .filter((device): device is typeof device & { expoPushToken: string } => Boolean(device.expoPushToken))
      .map((device) => ({
        to: device.expoPushToken,
        title: `${input.agentLabel} requests approval`,
        body: input.actionSummary,
        data: {
          type: "approval_request" as const,
          approvalRequestId: approvalRequest.id,
          action: input.endpointSlug,
          agent: input.agentLabel,
          summary: input.actionSummary
        },
        priority: "high" as const,
        sound: "default" as const
      }))
  )

  return approvalRequest
}

export async function waitForApproval(
  approvalRequestId: string,
  timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<ApprovalStatus> {
  const start = Date.now()

  while (Date.now() - start < timeoutMs) {
    const approval = await prisma.approvalRequest.findUnique({
      where: { id: approvalRequestId }
    })

    if (!approval) {
      return "EXPIRED"
    }

    if (approval.status === "APPROVED") {
      return "APPROVED"
    }

    if (approval.status === "DENIED") {
      return "DENIED"
    }

    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS))
  }

  await prisma.approvalRequest.update({
    where: { id: approvalRequestId },
    data: { status: "EXPIRED" }
  })

  return "EXPIRED"
}

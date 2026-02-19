import { prisma, ApprovalStatus } from "@snip/db"
import { sendManualProxyApprovalNotification } from "./proxy-notification.service.js"

const DEFAULT_TIMEOUT_MS = 90_000
const POLL_INTERVAL_MS = 500

export interface CreateApprovalInput {
  proxiedRequestId: string
  userId: string
  agentLabel: string
  endpointSlug: string
  actionSummary: string
  serviceName: string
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

  await sendManualProxyApprovalNotification({
    userId: input.userId,
    requestId: input.proxiedRequestId,
    approvalRequestId: approvalRequest.id,
    agentLabel: input.agentLabel,
    action: input.endpointSlug,
    actionSummary: input.actionSummary,
    serviceName: input.serviceName
  })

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

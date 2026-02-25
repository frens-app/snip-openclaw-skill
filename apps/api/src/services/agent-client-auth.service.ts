import { prisma } from "@snip/db"
import { hashAgentBearerToken } from "../lib/tokenGen.js"

export async function findAgentClientCredentialByBearerToken(rawBearerToken: string) {
  return prisma.agentClientCredential.findUnique({
    where: {
      bearerTokenHash: hashAgentBearerToken(rawBearerToken)
    },
    include: {
      agentClient: {
        include: {
          user: true
        }
      }
    }
  })
}

export async function findAgentClientCredentialByBearerTokenWithPermissions(rawBearerToken: string) {
  return prisma.agentClientCredential.findUnique({
    where: {
      bearerTokenHash: hashAgentBearerToken(rawBearerToken)
    },
    include: {
      agentClient: {
        include: {
          user: true,
          permissions: {
            include: {
              operation: {
                include: {
                  api: true
                }
              }
            }
          }
        }
      }
    }
  })
}

export async function touchAgentClientUsage(input: { agentClientId: string; credentialId: string }) {
  const now = new Date()
  await prisma.$transaction([
    prisma.agentClient.update({
      where: { id: input.agentClientId },
      data: { lastUsedAt: now }
    }),
    prisma.agentClientCredential.update({
      where: { id: input.credentialId },
      data: { lastUsedAt: now }
    })
  ])
}

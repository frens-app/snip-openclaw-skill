import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from "fastify"
import { AuthProvider, prisma } from "@snip/db"
import { verifyAppleIdToken, verifyGoogleIdToken } from "../../services/oidc.service.js"

function normalizeName(name?: string): string | null {
  const trimmed = name?.trim()
  return trimmed ? trimmed : null
}

async function issueSessionToken(app: { jwt: { sign: (payload: object, options: { expiresIn: string }) => string } }, user: { id: string; email: string; name: string | null }) {
  const token = app.jwt.sign(
    {
      userId: user.id,
      email: user.email
    },
    {
      expiresIn: "7d"
    }
  )

  return {
    token,
    user: {
      id: user.id,
      email: user.email,
      name: user.name
    }
  }
}

async function upsertIdentityUser(input: {
  provider: AuthProvider
  subject: string
  email?: string
  name?: string
}) {
  const existingIdentity = await prisma.authIdentity.findUnique({
    where: {
      provider_subject: {
        provider: input.provider,
        subject: input.subject
      }
    },
    include: {
      user: true
    }
  })

  if (existingIdentity) {
    const desiredName = normalizeName(input.name)

    if (desiredName && existingIdentity.user.name !== desiredName) {
      await prisma.user.update({
        where: { id: existingIdentity.user.id },
        data: {
          name: desiredName
        }
      })
    }

    return {
      id: existingIdentity.user.id,
      email: existingIdentity.user.email,
      name: desiredName ?? existingIdentity.user.name
    }
  }

  if (!input.email) {
    throw new Error("No email present in identity token")
  }

  const existingUser = await prisma.user.findUnique({
    where: { email: input.email }
  })

  if (existingUser) {
    await prisma.authIdentity.create({
      data: {
        userId: existingUser.id,
        provider: input.provider,
        subject: input.subject,
        email: input.email
      }
    })

    const desiredName = normalizeName(input.name)
    if (desiredName && existingUser.name !== desiredName) {
      const updated = await prisma.user.update({
        where: { id: existingUser.id },
        data: {
          name: desiredName
        }
      })
      return {
        id: updated.id,
        email: updated.email,
        name: updated.name
      }
    }

    return {
      id: existingUser.id,
      email: existingUser.email,
      name: existingUser.name
    }
  }

  const user = await prisma.user.create({
    data: {
      email: input.email,
      name: normalizeName(input.name)
    }
  })

  await prisma.authIdentity.create({
    data: {
      userId: user.id,
      provider: input.provider,
      subject: input.subject,
      email: input.email
    }
  })

  return {
    id: user.id,
    email: user.email,
    name: user.name
  }
}

const authRoutes: FastifyPluginAsync = async (app) => {
  const handleGoogleAuth = async (request: FastifyRequest, reply: FastifyReply) => {
    const body = request.body as { idToken?: string; name?: string }
    const authDebugEnabled = process.env.AUTH_DEBUG === "true"

    if (!body?.idToken) {
      return reply.status(400).send({ message: "idToken is required" })
    }

    try {
      const identity = await verifyGoogleIdToken(body.idToken)
      const user = await upsertIdentityUser({
        provider: "GOOGLE",
        subject: identity.subject,
        ...(identity.email ? { email: identity.email } : {}),
        ...((body.name ?? identity.name) ? { name: body.name ?? identity.name } : {})
      })

      return issueSessionToken(app, user)
    } catch (error) {
      app.log.warn(
        {
          err: error,
          configuredGoogleAudiences: process.env.GOOGLE_AUTH_CLIENT_IDS ?? process.env.GOOGLE_CLIENT_ID ?? ""
        },
        "Google token verification failed"
      )
      if (authDebugEnabled) {
        app.log.warn(
          {
            err: error,
            configuredGoogleAudiences: process.env.GOOGLE_AUTH_CLIENT_IDS ?? process.env.GOOGLE_CLIENT_ID ?? ""
          },
          "[auth-debug] Google token verification failed"
        )
      }
      return reply.status(401).send({
        message: error instanceof Error ? error.message : "Invalid Google token"
      })
    }
  }

  const handleAppleAuth = async (request: FastifyRequest, reply: FastifyReply) => {
    const body = request.body as { idToken?: string; name?: string; nonce?: string }
    const authDebugEnabled = process.env.AUTH_DEBUG === "true"

    if (!body?.idToken) {
      return reply.status(400).send({ message: "idToken is required" })
    }

    try {
      const identity = await verifyAppleIdToken(body.idToken)
      if (body.nonce && identity.nonce && body.nonce !== identity.nonce) {
        return reply.status(401).send({ message: "Invalid Apple token nonce" })
      }
      const user = await upsertIdentityUser({
        provider: "APPLE",
        subject: identity.subject,
        ...(identity.email ? { email: identity.email } : {}),
        ...(body.name ? { name: body.name } : {})
      })

      return issueSessionToken(app, user)
    } catch (error) {
      if (authDebugEnabled) {
        app.log.warn(
          {
            err: error,
            configuredAppleAudiences: process.env.APPLE_AUTH_CLIENT_IDS ?? process.env.APPLE_CLIENT_ID ?? ""
          },
          "[auth-debug] Apple token verification failed"
        )
      }
      return reply.status(401).send({
        message: error instanceof Error ? error.message : "Invalid Apple token"
      })
    }
  }

  app.post("/oauth/google", handleGoogleAuth)
  app.post("/google", handleGoogleAuth)

  app.post("/oauth/apple", handleAppleAuth)
  app.post("/apple", handleAppleAuth)

  app.get(
    "/me",
    {
      preHandler: [app.authenticate]
    },
    async (request, reply) => {
      if (!request.authUser) {
        return reply.status(401).send({ message: "Unauthorized" })
      }

      const user = await prisma.user.findUnique({
        where: { id: request.authUser.userId }
      })

      if (!user) {
        return reply.status(404).send({ message: "User not found" })
      }

      return {
        id: user.id,
        email: user.email,
        name: user.name,
        createdAt: user.createdAt
      }
    }
  )
}

export default authRoutes

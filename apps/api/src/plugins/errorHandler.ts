import fp from "fastify-plugin"

export default fp(async (app) => {
  app.setErrorHandler((error, _request, reply) => {
    app.log.error(error)

    if (reply.sent) {
      return
    }

    const err =
      error instanceof Error
        ? error
        : new Error(typeof error === "string" ? error : "Unexpected error")

    const statusCode =
      "statusCode" in err && typeof (err as { statusCode?: unknown }).statusCode === "number"
        ? ((err as { statusCode: number }).statusCode >= 400
            ? (err as { statusCode: number }).statusCode
            : 500)
        : 500

    reply.status(statusCode).send({
      error: err.name,
      message: err.message,
      statusCode
    })
  })
})

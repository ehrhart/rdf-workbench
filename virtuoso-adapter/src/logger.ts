import winston from 'winston'

export const logger = winston.createLogger({
  level: 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.json()
  ),
  transports: [
    new winston.transports.Console(),
    new winston.transports.File({ filename: 'api-server.log' })
  ]
})

export function runInBackground(
  label: string,
  work: () => Promise<void>
): void {
  setImmediate(() => {
    void work().catch((error) => {
      logger.error(`Background task failed: ${label}`, {
        error: error instanceof Error ? error.message : String(error)
      })
    })
  })
}

/**
 * A route failure tagged with the ops label the central error handler
 * logs and returns in the 500 body. The message stays the underlying
 * error's message.
 */
export class RouteError extends Error {
  readonly opsLabel: string

  constructor(opsLabel: string, cause: unknown) {
    super(cause instanceof Error ? cause.message : String(cause))
    this.name = 'RouteError'
    this.opsLabel = opsLabel
  }
}

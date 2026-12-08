import * as Sentry from "@sentry/node"
import { logger } from "@trigger.dev/sdk"

type Attributes = Record<string, unknown>

/** Sentry log attributes must be primitives; errors and objects are flattened. */
function toSentry(attributes: Attributes = {}) {
  return Object.fromEntries(
    Object.entries(attributes).map(([key, value]) => {
      if (value instanceof Error) return [key, value.message]
      if (value === null || typeof value !== "object") return [key, value]
      return [key, JSON.stringify(value)]
    })
  ) as Record<string, string | number | boolean | undefined>
}

/** Logs to the Trigger.dev run and to Sentry Logs. */
export const log = {
  info(message: string, attributes?: Attributes) {
    logger.info(message, attributes)
    Sentry.logger.info(message, toSentry(attributes))
  },
  warn(message: string, attributes?: Attributes) {
    logger.warn(message, attributes)
    Sentry.logger.warn(message, toSentry(attributes))
  },
  error(message: string, attributes?: Attributes) {
    logger.error(message, attributes)
    Sentry.logger.error(message, toSentry(attributes))
  },
}

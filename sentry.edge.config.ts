import * as Sentry from "@sentry/nextjs"

Sentry.init({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  environment: process.env.NODE_ENV,
  // Demo: every trace in every environment. Lower before real traffic.
  tracesSampleRate: 1.0,
  // Demo: every console call becomes a Sentry Log.
  integrations: [Sentry.consoleLoggingIntegration({ levels: ["log", "info", "warn", "error", "debug", "trace", "assert"] })],
})

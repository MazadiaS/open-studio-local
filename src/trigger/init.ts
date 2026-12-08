import * as Sentry from "@sentry/node"
import { tasks } from "@trigger.dev/sdk"

// Errors and logs only: Trigger.dev runs its own OpenTelemetry, so Sentry's
// default (tracing) integrations stay off here.
Sentry.init({
  dsn: process.env.SENTRY_DSN,
  defaultIntegrations: false,
  environment:
    process.env.NODE_ENV === "production" ? "production" : "development",
})

// Every log from this attempt carries the task and run it came from.
tasks.onStartAttempt(({ ctx }) => {
  Sentry.getGlobalScope().setAttributes({
    task: ctx.task.id,
    run_id: ctx.run.id,
    attempt: ctx.attempt.number,
  })
})

tasks.onSuccess(({ ctx }) => {
  Sentry.logger.info("Task run succeeded", {
    duration_ms: Date.now() - ctx.run.startedAt.getTime(),
  })
})

// Fires once a run has failed for good, after its retries.
tasks.onFailure(({ error, ctx }) => {
  Sentry.captureException(error, {
    tags: { task: ctx.task.id },
    extra: { runId: ctx.run.id, attempt: ctx.attempt.number },
  })
  Sentry.logger.error("Task run failed", {
    error: error instanceof Error ? error.message : String(error),
  })
})

// Logs are buffered; send them before the run is suspended or ends.
tasks.onWait(async () => {
  await Sentry.flush(2000)
})
tasks.onComplete(async () => {
  await Sentry.flush(2000)
})

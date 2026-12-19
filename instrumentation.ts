/**
 * Runs once when the server starts, before it takes requests: applies the
 * database migrations and starts the generation worker (the local stand-in
 * for upstream's Trigger.dev tasks) and the Scene Remake worker.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return

  const { migrateDb } = await import("@/lib/db")
  await migrateDb()

  if (process.env.OPENSTUDIO_WORKER !== "0") {
    const { startWorker } = await import("@/lib/local/worker")
    startWorker()
    const { startRemakeWorker } = await import("@/lib/remake/worker")
    startRemakeWorker()
  }
}

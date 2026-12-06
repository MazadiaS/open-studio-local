import { auth, idempotencyKeys, runs, tasks } from "@trigger.dev/sdk"
import { and, desc, eq, isNull, or } from "drizzle-orm"

import { refund } from "@/lib/credits"
import { getDb, schema } from "@/lib/db"
import type { GenerationRow } from "@/lib/db/schema"
import { TASK_IDS, type GenerationKind, type Job } from "@/lib/generation"
import { deleteObject } from "@/lib/storage"

/** How long a pending row may go without a run before one is looked for. */
const DISPATCH_GRACE_MS = 2 * 60 * 1000

/** Shapes a row for the browser, with a token to follow it while it runs. */
export async function toJob(row: GenerationRow): Promise<Job> {
  const pending = row.status === "pending" && row.runId

  return {
    id: row.id,
    userId: row.userId,
    settings: row.settings,
    credits: row.credits,
    createdAt: row.createdAt.getTime(),
    status: row.status,
    error: row.error ?? undefined,
    outputs: row.outputs.map((output, index) => ({
      url: `/api/generations/${row.id}/file?i=${index}`,
      contentType: output.contentType,
    })),
    runId: pending ? row.runId! : undefined,
    publicAccessToken: pending
      ? await auth.createPublicToken({
          scopes: { read: { runs: [row.runId!] } },
          expirationTime: "1d",
        })
      : undefined,
  }
}

/**
 * Hands a generation to its Trigger.dev task and returns the run's id. Keyed
 * by the generation, so asking again returns the run it already has instead
 * of starting, and paying for, a second one.
 */
export async function dispatch(row: Pick<GenerationRow, "id" | "kind" | "orgId" | "userId">) {
  const handle = await tasks.trigger(
    TASK_IDS[row.kind],
    { generationId: row.id },
    {
      tags: [row.orgId, row.userId],
      // A backlog expires instead of running, and charging, hours later.
      ttl: "15m",
      idempotencyKey: await idempotencyKeys.create(row.id, { scope: "global" }),
    }
  )
  return handle.id
}

/**
 * Records which run is doing a generation. The run exists by now, so a failed
 * write is not a failed generation: it is logged, and `reconcile` finds the
 * run again later.
 */
export async function saveRunId(id: string, runId: string) {
  try {
    await getDb()
      .update(schema.generations)
      .set({ runId })
      .where(eq(schema.generations.id, id))
  } catch (error) {
    console.error("Failed to record the run of generation", id, error)
  }
}

/**
 * Marks a pending generation as failed and gives its credits back, together
 * or not at all. Does nothing if it already settled, so the task and the
 * reconciler can both call it.
 */
export async function failGeneration(id: string, message: string) {
  return getDb().transaction(async (tx) => {
    const [failed] = await tx
      .update(schema.generations)
      .set({ status: "error", error: message, completedAt: new Date() })
      .where(
        and(eq(schema.generations.id, id), eq(schema.generations.status, "pending"))
      )
      .returning()
    if (!failed) return undefined

    await refund(failed, tx)
    // The member removed it while it was pending; it was kept only for this.
    if (failed.removedAt) {
      await tx.delete(schema.generations).where(eq(schema.generations.id, id))
    }
    return failed
  })
}

/**
 * The task records how its own run ends, but a run that never starts, such as
 * one that expires in the queue or is cancelled, cannot. This settles a
 * pending row whose run is over without having done so.
 */
async function reconcile(row: GenerationRow): Promise<GenerationRow> {
  if (row.status !== "pending") return row

  try {
    let runId = row.runId
    if (!runId) {
      // The request that created it is probably still handing it over.
      if (Date.now() - row.createdAt.getTime() < DISPATCH_GRACE_MS) return row
      // Its run was never recorded. This returns that run, or starts the one
      // the organization paid for if the handover never happened.
      runId = await dispatch(row)
      await saveRunId(row.id, runId)
      row = { ...row, runId }
    }

    const run = await runs.retrieve(runId)
    if (!run.isCompleted || run.isSuccess) return row

    const settled = await failGeneration(
      row.id,
      run.status === "EXPIRED"
        ? "The generation waited too long to start. Try again."
        : (run.error?.message ?? "The generation did not finish.")
    )
    if (settled) return settled

    // The task settled it in the meantime.
    const [current] = await getDb()
      .select()
      .from(schema.generations)
      .where(eq(schema.generations.id, row.id))
    return current ?? row
  } catch (error) {
    console.error("Failed to reconcile generation", row.id, error)
    return row
  }
}

/** An organization's generations of one kind, newest first. */
export async function listJobs(orgId: string, kind: GenerationKind) {
  const rows = await getDb()
    .select()
    .from(schema.generations)
    .where(
      and(
        eq(schema.generations.orgId, orgId),
        eq(schema.generations.kind, kind),
        // Removed ones are loaded while pending, only to be reconciled.
        or(
          isNull(schema.generations.removedAt),
          eq(schema.generations.status, "pending")
        )
      )
    )
    .orderBy(desc(schema.generations.createdAt))
    .limit(100)

  const reconciled = await Promise.all(rows.map(reconcile))
  return Promise.all(reconciled.filter((row) => !row.removedAt).map(toJob))
}

/** Removes stored files, logging rather than failing on one that will not go. */
export async function deleteOutputs(row: Pick<GenerationRow, "outputs">) {
  await Promise.all(
    row.outputs.map((output) =>
      deleteObject(output.key).catch((error) =>
        console.error("Failed to delete stored file", output.key, error)
      )
    )
  )
}

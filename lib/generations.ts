import { auth, runs } from "@trigger.dev/sdk"
import { and, desc, eq } from "drizzle-orm"

import { refund } from "@/lib/credits"
import { getDb, schema } from "@/lib/db"
import type { GenerationRow } from "@/lib/db/schema"
import type { GenerationKind, Job } from "@/lib/generation"
import { deleteObject } from "@/lib/storage"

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
 * Marks a pending generation as failed and gives its credits back. Does
 * nothing if it already settled, so the task and the reconciler can both
 * call it.
 */
export async function failGeneration(id: string, message: string) {
  const [failed] = await getDb()
    .update(schema.generations)
    .set({ status: "error", error: message, completedAt: new Date() })
    .where(
      and(eq(schema.generations.id, id), eq(schema.generations.status, "pending"))
    )
    .returning()

  if (failed) await refund(failed)
  return failed
}

/**
 * The task records how its own run ends, but a run that never starts, such as
 * one that expires in the queue or is cancelled, cannot. This settles a
 * pending row whose run is over without having done so.
 */
async function reconcile(row: GenerationRow): Promise<GenerationRow> {
  if (row.status !== "pending" || !row.runId) return row

  try {
    const run = await runs.retrieve(row.runId)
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
      and(eq(schema.generations.orgId, orgId), eq(schema.generations.kind, kind))
    )
    .orderBy(desc(schema.generations.createdAt))
    .limit(100)

  return Promise.all(rows.map(async (row) => toJob(await reconcile(row))))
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

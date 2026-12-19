import { and, desc, eq, isNull } from "drizzle-orm"

import { getDb, schema } from "@/lib/db"
import type { GenerationRow, StoredOutput } from "@/lib/db/schema"
import type { GenerationKind, Job } from "@/lib/generation"
import { getStep } from "@/lib/local/steps"
import { deleteObject, outputKey, putObject } from "@/lib/storage"

/**
 * Local edition: a generation is a row; the worker in this process picks up
 * pending rows one at a time (lib/local/worker.ts). No runs, tokens or
 * refunds: nothing is charged.
 */

/** Shapes a row for the browser, with the step its job is on. */
export function toJob(row: GenerationRow): Job {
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
    step: row.status === "pending" ? (getStep(row.id) ?? "Waiting for the worker") : undefined,
  }
}

/**
 * Marks a pending generation as failed. Does nothing if it already settled.
 * A generation the member removed while pending is dropped instead.
 */
export async function failGeneration(id: string, message: string) {
  const db = getDb()
  const [failed] = await db
    .update(schema.generations)
    .set({ status: "error", error: message, completedAt: new Date() })
    .where(and(eq(schema.generations.id, id), eq(schema.generations.status, "pending")))
    .returning()
  if (failed?.removedAt) {
    await db.delete(schema.generations).where(eq(schema.generations.id, id))
  }
  return failed
}

export type GeneratedFile = { body: Uint8Array; contentType: string }

/** Stores the results and marks the generation completed. */
export async function completeGeneration(row: GenerationRow, files: GeneratedFile[]) {
  const outputs: StoredOutput[] = files.map((file, index) => ({
    key: outputKey(row.orgId, row.id, index, file.contentType),
    contentType: file.contentType,
  }))
  for (const [index, file] of files.entries()) {
    await putObject(outputs[index].key, file.body, file.contentType)
  }

  const db = getDb()
  const updated = await db
    .update(schema.generations)
    .set({ status: "completed", outputs, completedAt: new Date() })
    .where(and(eq(schema.generations.id, row.id), isNull(schema.generations.removedAt)))
    .returning({ id: schema.generations.id })

  // Removed while it was running: drop the result and the row kept for it.
  if (updated.length === 0) {
    await deleteOutputs({ outputs })
    await db.delete(schema.generations).where(eq(schema.generations.id, row.id))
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
        isNull(schema.generations.removedAt)
      )
    )
    .orderBy(desc(schema.generations.createdAt))
    .limit(100)

  return rows.map(toJob)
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

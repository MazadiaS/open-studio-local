import { schedules } from "@trigger.dev/sdk"
import { log } from "./log"

import {
  UPLOADS_ROOT,
  UPLOAD_TTL_MS,
  deleteObject,
  listObjects,
} from "@/lib/storage"

/**
 * Deletes reference uploads older than a day, every hour. References are only
 * read while their generation runs, so nothing that old is still needed, and
 * without this an organization's uploads would stay in the bucket for good.
 */
export const sweepUploadsTask = schedules.task({
  id: "sweep-uploads",
  cron: "0 * * * *",
  run: async () => {
    const cutoff = Date.now() - UPLOAD_TTL_MS
    const expired = (await listObjects(UPLOADS_ROOT)).filter(
      (object) => object.modifiedAt.getTime() < cutoff
    )

    let deleted = 0
    for (const object of expired) {
      try {
        await deleteObject(object.key)
        deleted++
      } catch (error) {
        // Left for the next sweep.
        log.warn("Failed to delete an expired upload", { key: object.key, error })
      }
    }

    return { expired: expired.length, deleted }
  },
})

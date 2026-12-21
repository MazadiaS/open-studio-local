import { access } from "node:fs/promises"
import path from "node:path"

import { QWEN_DIR } from "@/lib/local/qwen"
import { wanAnimateMissing } from "@/lib/local/wan-animate"
import { RECAST_REQUIRED, UPSCALE_REQUIRED } from "@/lib/recast/graphs"

async function missingOf(files: string[], dir: string) {
  const missing: string[] = []
  for (const file of files) await access(path.join(dir, file)).catch(() => missing.push(file))
  return missing
}

/**
 * What the :8190 ComfyUI lacks for each Recast engine (empty = installed).
 * Checked on disk, because that server is usually not running.
 */
export async function recastMissing(dir = QWEN_DIR) {
  const [vace, upscale, animate] = await Promise.all([
    missingOf(RECAST_REQUIRED, dir),
    missingOf(UPSCALE_REQUIRED, dir),
    wanAnimateMissing(dir),
  ])
  return { vace, upscale, animate }
}

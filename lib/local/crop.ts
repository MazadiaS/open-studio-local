import { execFile } from "node:child_process"
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { promisify } from "node:util"

type Size = { width: number; height: number }

const run = promisify(execFile)

/**
 * Center-crops a two-pass clip to its delivery size (1920x1088 → 1920x1080)
 * with ffmpeg on the CPU, re-encoding the video once at high quality and
 * copying the sound.
 */
export async function cropVideo(body: Uint8Array, full: Size, output: Size) {
  if (output.width === full.width && output.height === full.height) return body
  const dir = await mkdtemp(path.join(tmpdir(), "openstudio-crop-"))
  try {
    const input = path.join(dir, "in.mp4")
    const cropped = path.join(dir, "out.mp4")
    await writeFile(input, body)
    const x = Math.floor((full.width - output.width) / 2)
    const y = Math.floor((full.height - output.height) / 2)
    await run(
      "ffmpeg",
      [
        "-y", "-loglevel", "error", "-i", input,
        "-vf", `crop=${output.width}:${output.height}:${x}:${y}`,
        "-c:v", "libx264", "-crf", "16", "-preset", "slow", "-pix_fmt", "yuv420p",
        "-c:a", "copy", "-movflags", "+faststart",
        cropped,
      ],
      { timeout: 30 * 60 * 1000 }
    )
    return new Uint8Array(await readFile(cropped))
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

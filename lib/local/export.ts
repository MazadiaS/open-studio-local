import { execFile } from "node:child_process"
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { promisify } from "node:util"

/**
 * The ffmpeg steps after ComfyUI, on the CPU:
 * - 1080p: crop 1920x1088 → 1920x1080 (libx264 crf 16 slow), mux the FLAC
 *   sound from job A (as hd1080_split.py does);
 * - every clip with sound: loudness to -16 LUFS, true peak -1.5 dB (single-pass
 *   loudnorm). H3's sound varies a lot: a 1080p clip peaked at -17.4 dBFS and
 *   was quiet, a 480p clip peaked at 0 dBFS. OPENSTUDIO_LOUDNORM=0 turns it off.
 */

type Size = { width: number; height: number }

export const LOUDNORM = process.env.OPENSTUDIO_LOUDNORM !== "0"
const LOUDNORM_ARGS = ["-af", "loudnorm=I=-16:TP=-1.5", "-ar", "48000"]

const run = promisify(execFile)

async function withFiles(
  inputs: Record<string, Uint8Array>,
  args: (paths: Record<string, string>, output: string) => string[]
) {
  const dir = await mkdtemp(path.join(tmpdir(), "openstudio-export-"))
  try {
    const paths: Record<string, string> = {}
    for (const [name, body] of Object.entries(inputs)) {
      paths[name] = path.join(dir, name)
      await writeFile(paths[name], body)
    }
    const output = path.join(dir, "out.mp4")
    await run("ffmpeg", ["-y", "-loglevel", "error", ...args(paths, output)], {
      timeout: 30 * 60 * 1000,
    })
    return new Uint8Array(await readFile(output))
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

/** The 1080p export: the silent full-size clip, cropped, with job A's sound. */
export function exportTwoPass(options: {
  silent: Uint8Array
  audio?: Uint8Array
  full: Size
  output: Size
  loudnorm?: boolean
}) {
  const { silent, audio, full, output, loudnorm = LOUDNORM } = options
  const crop = output.width !== full.width || output.height !== full.height
  const x = Math.floor((full.width - output.width) / 2)
  const y = Math.floor((full.height - output.height) / 2)
  return withFiles(
    { "silent.mp4": silent, ...(audio && { "audio.flac": audio }) },
    (files, out) => [
      "-i", files["silent.mp4"],
      ...(audio ? ["-i", files["audio.flac"], "-map", "0:v", "-map", "1:a"] : []),
      ...(crop
        ? ["-vf", `crop=${output.width}:${output.height}:${x}:${y}`,
           "-c:v", "libx264", "-crf", "16", "-preset", "slow", "-pix_fmt", "yuv420p"]
        : ["-c:v", "copy"]),
      ...(audio ? [...(loudnorm ? LOUDNORM_ARGS : []), "-c:a", "aac", "-b:a", "192k", "-shortest"] : []),
      "-movflags", "+faststart",
      out,
    ]
  )
}

/** Loudness only (480p/768p clips): the video stream is copied untouched. */
export function normalizeLoudness(clip: Uint8Array) {
  return withFiles({ "clip.mp4": clip }, (files, out) => [
    "-i", files["clip.mp4"],
    "-map", "0:v", "-map", "0:a",
    "-c:v", "copy",
    ...LOUDNORM_ARGS,
    "-c:a", "aac", "-b:a", "192k",
    "-movflags", "+faststart",
    out,
  ])
}

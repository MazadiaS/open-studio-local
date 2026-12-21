import { execFile } from "node:child_process"
import { promisify } from "node:util"

import type { Point } from "@/lib/recast/types"
import { WORK_FPS } from "@/lib/recast/sizes"

/**
 * Recast's CPU steps with ffmpeg / ffprobe: prepare the working clip, cut and
 * pad windows, join them, mux the sound back, make the compare video and the
 * reference sheets. Argument arrays only (no shell).
 */

const run = promisify(execFile)
const MINUTE = 60_000

/** Quality of the clips that go back into ComfyUI (visually lossless: they are pasted back as final pixels). */
const INTERMEDIATE = ["-c:v", "libx264", "-preset", "medium", "-crf", "10", "-pix_fmt", "yuv420p"]

export async function ffmpeg(args: string[], timeoutMs = 30 * MINUTE) {
  try {
    await run("ffmpeg", ["-y", "-nostdin", "-loglevel", "error", ...args], { timeout: timeoutMs, maxBuffer: 16 * 1024 * 1024 })
  } catch (error) {
    const stderr = (error as { stderr?: string }).stderr?.trim().split("\n").slice(-3).join(" | ")
    throw new Error(`ffmpeg failed${stderr ? `: ${stderr}` : "."}`)
  }
}

type FfprobeStream = {
  codec_type: string
  codec_name?: string
  width?: number
  height?: number
  r_frame_rate?: string
  avg_frame_rate?: string
  nb_frames?: string
  nb_read_frames?: string
  duration?: string
  sample_aspect_ratio?: string
  tags?: Record<string, string>
  side_data_list?: { rotation?: number }[]
}

async function ffprobe(file: string, countFrames: boolean) {
  const { stdout } = await run(
    "ffprobe",
    [
      "-v",
      "error",
      ...(countFrames ? ["-count_frames"] : []),
      "-print_format",
      "json",
      "-show_format",
      "-show_streams",
      file,
    ],
    { timeout: 10 * MINUTE, maxBuffer: 16 * 1024 * 1024 }
  ).catch(() => {
    throw new Error("This file could not be read as a video.")
  })
  return JSON.parse(stdout) as { streams: FfprobeStream[]; format: { duration?: string; format_name?: string } }
}

const rate = (value?: string) => {
  const [num, den] = (value ?? "0/1").split("/").map(Number)
  return den ? num / den : 0
}

export type VideoInfo = {
  /** Display size (rotation and pixel shape applied). */
  width: number
  height: number
  duration: number
  fps: number
  hasAudio: boolean
  codec: string
  /** Frame count (from the container, or counted). */
  frames: number
}

/** What a clip is. Frames are counted only when the container does not say. */
export async function probeVideo(file: string, { countFrames = false } = {}): Promise<VideoInfo> {
  let info = await ffprobe(file, false)
  let video = info.streams.find((stream) => stream.codec_type === "video")
  if (!video?.width || !video.height) throw new Error("This file has no video.")
  if (countFrames && !Number(video.nb_frames)) {
    info = await ffprobe(file, true)
    video = info.streams.find((stream) => stream.codec_type === "video")!
  }
  const rotation = Math.abs(Number(video.side_data_list?.find((data) => data.rotation !== undefined)?.rotation ?? video.tags?.rotate ?? 0))
  const [sarNum, sarDen] = (video.sample_aspect_ratio ?? "1:1").split(":").map(Number)
  const sar = sarNum > 0 && sarDen > 0 ? sarNum / sarDen : 1
  let width = Math.round(video.width! * sar)
  let height = video.height!
  if (rotation % 180 === 90) [width, height] = [height, width]
  const duration = Number(info.format.duration ?? video.duration ?? 0)
  const fps = rate(video.avg_frame_rate) || rate(video.r_frame_rate)
  const frames = Number(video.nb_read_frames ?? video.nb_frames ?? 0) || Math.round(duration * fps)
  return {
    width,
    height,
    duration,
    fps,
    hasAudio: info.streams.some((stream) => stream.codec_type === "audio"),
    codec: video.codec_name ?? "",
    frames,
  }
}

/** The exact frame count of one of our clips. */
export async function countFrames(file: string) {
  return (await probeVideo(file, { countFrames: true })).frames
}

/**
 * The working clip: the trim at 16 fps, scaled to cover width x height and
 * centre-cropped, H.264 crf 14, no sound; the sound (if any) as AAC; frame 0 as PNG.
 */
export async function prepareClip(options: {
  source: string
  start: number
  duration: number
  width: number
  height: number
  work: string
  audio?: string
  first: string
}) {
  const { source, start, duration, width, height } = options
  const seek = ["-ss", start.toFixed(3), "-t", duration.toFixed(3), "-i", source]
  await ffmpeg(
    [
      ...seek,
      "-an",
      "-vf",
      `fps=${WORK_FPS},scale=${width}:${height}:force_original_aspect_ratio=increase:flags=lanczos,crop=${width}:${height},setsar=1`,
      // The fps filter can round up to one frame more than the trim holds (97 for 6.0 s).
      "-frames:v",
      String(Math.max(1, Math.round(duration * WORK_FPS))),
      "-c:v",
      "libx264",
      "-preset",
      "medium",
      "-crf",
      "14",
      "-pix_fmt",
      "yuv420p",
      "-movflags",
      "+faststart",
      options.work,
    ],
    20 * MINUTE
  )
  if (options.audio) {
    await ffmpeg([...seek, "-vn", "-c:a", "aac", "-b:a", "192k", options.audio], 10 * MINUTE)
  }
  await ffmpeg(["-i", options.work, "-frames:v", "1", "-update", "1", options.first])
}

/**
 * Frames start..start+count of a 16 fps clip, padded to `length` by repeating
 * the last frame (the last window, or an upscale chunk on Wan's 4k+1 grid).
 */
export async function cutFrames(input: string, output: string, start: number, count: number, length: number) {
  const pad = Math.max(0, length - count)
  await ffmpeg([
    "-i",
    input,
    "-vf",
    `trim=start_frame=${start}:end_frame=${start + count},setpts=N/${WORK_FPS}/TB${pad ? `,tpad=stop_mode=clone:stop=${pad}` : ""},setsar=1`,
    "-frames:v",
    String(length),
    "-r",
    String(WORK_FPS),
    ...INTERMEDIATE,
    output,
  ])
}

/** A whole clip padded to `length` frames (the last frame repeated): a mask the windows read with skip/cap. */
export async function padClip(input: string, output: string, frames: number, length: number) {
  await cutFrames(input, output, 0, frames, length)
}

/** Windows joined: the first whole, each later one without its first `keeps[i]` (kept) frames, cut to `total`. */
export async function joinWindows(files: string[], output: string, keeps: number[], total: number) {
  const inputs = files.flatMap((file) => ["-i", file])
  const chains = files.map(
    (_, index) =>
      `[${index}:v]${keeps[index] ? `trim=start_frame=${keeps[index]},setpts=PTS-STARTPTS,` : ""}setsar=1,format=yuv420p[v${index}]`
  )
  const filter = `${chains.join(";")};${files.map((_, index) => `[v${index}]`).join("")}concat=n=${files.length}:v=1:a=0,setpts=N/${WORK_FPS}/TB[out]`
  await ffmpeg([...inputs, "-filter_complex", filter, "-map", "[out]", "-frames:v", String(total), "-r", String(WORK_FPS), ...INTERMEDIATE, output])
}

/** Upscaled chunks joined back to back, each cut to its own frame count (they were padded for the model). */
export async function concatClips(files: string[], counts: number[], output: string) {
  const inputs = files.flatMap((file) => ["-i", file])
  const chains = files.map((_, index) => `[${index}:v]trim=end_frame=${counts[index]},setpts=PTS-STARTPTS,setsar=1,format=yuv420p[v${index}]`)
  const filter = `${chains.join(";")};${files.map((_, index) => `[v${index}]`).join("")}concat=n=${files.length}:v=1:a=0,setpts=N/${WORK_FPS}/TB[out]`
  const total = counts.reduce((sum, count) => sum + count, 0)
  await ffmpeg([
    ...inputs,
    "-filter_complex",
    filter,
    "-map",
    "[out]",
    "-frames:v",
    String(total),
    "-r",
    String(WORK_FPS),
    "-c:v",
    "libx264",
    "-preset",
    "medium",
    "-crf",
    "14",
    "-pix_fmt",
    "yuv420p",
    output,
  ])
}

/** The final file: the video as it is, with the clip's own sound (padded so the video sets the length). */
export async function muxAudio(video: string, audio: string | undefined, output: string) {
  await ffmpeg([
    "-i",
    video,
    ...(audio ? ["-i", audio, "-map", "0:v:0", "-map", "1:a:0", "-af", "apad", "-c:a", "aac", "-b:a", "192k", "-shortest"] : ["-map", "0:v:0"]),
    "-c:v",
    "copy",
    "-movflags",
    "+faststart",
    output,
  ])
}

/** Source | result side by side at one height, with the clip's sound. */
export async function compareVideo(work: string, result: string, audio: string | undefined, output: string, height: number) {
  const even = Math.round(height / 2) * 2
  await ffmpeg([
    "-i",
    work,
    "-i",
    result,
    ...(audio ? ["-i", audio] : []),
    "-filter_complex",
    `[0:v]scale=-2:${even}:flags=lanczos,setsar=1[a];[1:v]scale=-2:${even}:flags=lanczos,setsar=1[b];[a][b]hstack=inputs=2,format=yuv420p[v]`,
    "-map",
    "[v]",
    ...(audio ? ["-map", "2:a:0", "-af", "apad", "-c:a", "aac", "-b:a", "160k", "-shortest"] : []),
    "-r",
    String(WORK_FPS),
    "-c:v",
    "libx264",
    "-preset",
    "medium",
    "-crf",
    "18",
    "-movflags",
    "+faststart",
    output,
  ])
}

/**
 * Several reference pictures side by side on white (rows of up to 4), each
 * fitted into the same cell: one picture for Qwen's image slot or VACE's
 * reference.
 */
export async function referenceSheet(images: string[], output: string, cell = { width: 512, height: 768 }) {
  const columns = Math.min(4, images.length)
  const rows = Math.ceil(images.length / columns)
  const fit = images.map(
    (_, index) =>
      `[${index}:v]scale=${cell.width}:${cell.height}:force_original_aspect_ratio=decrease:flags=lanczos,pad=${cell.width}:${cell.height}:(ow-iw)/2:(oh-ih)/2:color=white,setsar=1,format=rgb24[c${index}]`
  )
  const rowLabels: string[] = []
  for (let row = 0; row < rows; row++) {
    const cells = images.map((_, index) => index).slice(row * columns, row * columns + columns)
    const label = `r${row}`
    const stacked = cells.length > 1 ? `${cells.map((index) => `[c${index}]`).join("")}hstack=inputs=${cells.length}` : `[c${cells[0]}]null`
    // A short last row is padded with white to the full width.
    const padded = cells.length < columns ? `,pad=${cell.width * columns}:${cell.height}:0:0:color=white` : ""
    fit.push(`${stacked}${padded}[${label}]`)
    rowLabels.push(`[${label}]`)
  }
  const final = rows > 1 ? `${rowLabels.join("")}vstack=inputs=${rows}[out]` : `${rowLabels[0]}null[out]`
  await ffmpeg([...images.flatMap((image) => ["-i", image]), "-filter_complex", [...fit, final].join(";"), "-map", "[out]", "-frames:v", "1", "-update", "1", output])
}

/**
 * Points inside a mask frame (white = target), for SAM2 to pick the same thing
 * up again at a later window's first frame: up to three points down the
 * middle of the mask (a third, half and two thirds of its height).
 */
export async function maskPoints(maskVideo: string, frame: number, width: number, height: number): Promise<Point[]> {
  const { stdout } = await run(
    "ffmpeg",
    [
      "-nostdin",
      "-loglevel",
      "error",
      "-i",
      maskVideo,
      "-vf",
      `select=eq(n\\,${frame}),scale=${width}:${height}`,
      "-frames:v",
      "1",
      "-f",
      "rawvideo",
      "-pix_fmt",
      "gray",
      "-",
    ],
    { encoding: "buffer", timeout: 5 * MINUTE, maxBuffer: width * height * 4 }
  )
  const pixels = stdout as Buffer
  if (pixels.length < width * height) return []
  const on = (x: number, y: number) => pixels[y * width + x] > 127
  let top = -1
  let bottom = -1
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (on(x, y)) {
        if (top < 0) top = y
        bottom = y
        break
      }
    }
  }
  if (top < 0) return []
  const points: Point[] = []
  for (const fraction of [1 / 3, 1 / 2, 2 / 3]) {
    const y = Math.round(top + (bottom - top) * fraction)
    const xs: number[] = []
    for (let x = 0; x < width; x++) if (on(x, y)) xs.push(x)
    if (!xs.length) continue
    // The middle one of the row's mask pixels (always inside the mask).
    points.push({ x: xs[Math.floor(xs.length / 2)], y })
  }
  return points
}

import { upscaleChunk, windowStarts } from "@/lib/recast/sizes"
import type { Mode, Resolution, TargetEngine } from "@/lib/recast/types"

/**
 * GPU time per stage on the RTX 3060 (12 GB), in minutes.
 *
 * CONSTANTS TO UPDATE. Measured through the app on 2026-12-21 (832x480,
 * 96-frame clip = 2 windows): swap windows 540 s (model load included) then
 * 448 s; restyle windows 500 s then 440 s; SAM2 tracking 20 s (40 s with
 * starting the server); Qwen keyframe 141 s with the server start; SeedVR2 to
 * 1872x1080 in 41-frame parts 289 + 280 + 125 s for 96 frames (= 9.75 min per
 * 81). Engine tests (one window each): peak VRAM 10.5 GB (VACE), 10.9 GB
 * (SeedVR2). Not measured: SeedVR2 to 720p, Wan2.2-Animate (VACE's figure).
 */
export const GPU_MINUTES = {
  /** Loading the video models once per task (540 - 448 s). */
  modelLoad: 1.5,
  /** One chained VACE 14B swap window (81 frames, 480p): 448 s. */
  vaceWindow: 7.5,
  /** One chained VACE 14B restyle window (81 frames, 480p): 440 s. */
  restyleWindow: 7.3,
  /** One Wan2.2-Animate window (81 frames, 480p): not measured, VACE's figure. */
  animateWindow: 7.5,
  /** SAM2 tracking per 81 frames, model load included (20 s measured). */
  sam2Per81: 0.35,
  /** One Qwen-Image-Edit keyframe, its model load included (66-141 s measured). */
  keyframe: 2,
  /** SeedVR2 upscale per 81 frames: 1080p measured (9.75 min); 720p scaled by pixel count, not measured. */
  upscale1080Per81: 10,
  upscale720Per81: 5,
}

export type EstimateInput = {
  mode: Mode
  resolution: Resolution
  /** Frames of the working clip (16 fps). */
  frames: number
  /** Swap: one engine per target (pass). */
  engines: TargetEngine[]
  /** Restyle: a keyframe has to be made first (none yet). Auto always makes one per version. */
  needsKeyframe: boolean
}

export type Estimate = { minutes: number; parts: { label: string; minutes: number }[] }

/** GPU minutes for ONE version (a run). */
export function estimateRun(input: EstimateInput): Estimate {
  const windows = windowStarts(Math.max(1, input.frames)).length
  const per81 = input.frames / 81
  const parts: Estimate["parts"] = [{ label: "Loading the models", minutes: GPU_MINUTES.modelLoad }]
  if (input.mode === "auto" || (input.mode === "restyle" && input.needsKeyframe)) {
    parts.push({ label: "Keyframe (Qwen-Image-Edit)", minutes: GPU_MINUTES.keyframe })
  }
  if (input.mode === "swap") {
    input.engines.forEach((engine, index) => {
      const each = engine === "animate" ? GPU_MINUTES.animateWindow + GPU_MINUTES.sam2Per81 : GPU_MINUTES.vaceWindow
      parts.push({
        label: `Pass ${index + 1}: ${windows} ${engine === "animate" ? "Wan2.2-Animate" : "VACE"} window${windows === 1 ? "" : "s"}`,
        minutes: windows * each,
      })
    })
  } else {
    parts.push({ label: `${windows} VACE window${windows === 1 ? "" : "s"}`, minutes: windows * GPU_MINUTES.restyleWindow })
  }
  if (input.resolution !== "480p") {
    const chunks = Math.ceil(input.frames / upscaleChunk(input.resolution))
    const rate = input.resolution === "1080p" ? GPU_MINUTES.upscale1080Per81 : GPU_MINUTES.upscale720Per81
    parts.push({ label: `Upscale to ${input.resolution} (SeedVR2, ${chunks} part${chunks === 1 ? "" : "s"})`, minutes: per81 * rate })
  }
  return { minutes: parts.reduce((total, part) => total + part.minutes, 0), parts }
}

/** GPU minutes to track a target with SAM2. */
export function estimateMask(frames: number) {
  return Math.max(1, frames / 81) * GPU_MINUTES.sam2Per81
}

/** "≈ 38 min", "≈ 1 h 20 min". */
export function formatMinutes(minutes: number) {
  const total = Math.max(1, Math.round(minutes))
  if (total < 60) return `≈ ${total} min`
  const hours = Math.floor(total / 60)
  const rest = total % 60
  return `≈ ${hours} h${rest ? ` ${rest} min` : ""}`
}

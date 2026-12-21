import { upscaleChunk, windowStarts } from "@/lib/recast/sizes"
import type { Mode, Resolution, TargetEngine } from "@/lib/recast/types"

/**
 * GPU time per stage on the RTX 3060 (12 GB), in minutes.
 *
 * CONSTANTS TO UPDATE. Measured on the GPU on 2026-12-21 (832x480, one
 * 81-frame window, model load included): VACE swap 475-555 s, VACE restyle
 * 445 s, SAM2 mask 20 s; peak VRAM 10.5 GB. Qwen keyframe 66-105 s. SeedVR2 to
 * 1872x1080: 595 s per 81 frames (256 px decode tiles, peak VRAM 10.9 GB).
 * Not measured yet: chained windows (load paid once), SeedVR2 to 720p,
 * Wan2.2-Animate per window (VACE's swap figure stands in).
 */
export const GPU_MINUTES = {
  /** Loading the video models once per task. */
  modelLoad: 1.5,
  /** One VACE 14B swap window (81 frames, 480p): 555 s measured incl. load, minus the load. */
  vaceWindow: 8,
  /** One VACE 14B restyle window (81 frames, 480p): 445 s measured incl. load, minus the load. */
  restyleWindow: 6,
  /** One Wan2.2-Animate window (81 frames, 480p): not measured, VACE's figure. */
  animateWindow: 8,
  /** SAM2 tracking per 81 frames, model load included (20 s measured). */
  sam2Per81: 0.35,
  /** One Qwen-Image-Edit keyframe. */
  keyframe: 1.5,
  /** SeedVR2 upscale per 81 frames: 1080p measured (595 s); 720p scaled by pixel count, not measured. */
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

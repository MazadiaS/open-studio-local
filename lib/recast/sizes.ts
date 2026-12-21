/**
 * Frame and size math for Recast. The working clip is 16 fps (Wan's rate) at a
 * size whose short edge is about 480 px (multiples of 16); the video models run
 * in windows of 81 frames that overlap by 5.
 */

export const WORK_FPS = 16
export const WINDOW = 81
export const OVERLAP = 5
export const MIN_SECONDS = 4
export const MAX_SECONDS = 30

/** The working size for a picture of this shape (scaled to cover it, centre-cropped). */
export function workingSize(width: number, height: number) {
  const aspect = width / height
  if (aspect >= 1.5) return { width: 832, height: 480 }
  if (aspect >= 1.2) return { width: 704, height: 528 }
  if (aspect > 0.83) return { width: 624, height: 624 }
  if (aspect > 0.67) return { width: 528, height: 704 }
  return { width: 480, height: 832 }
}

/** Window start frames for a clip of `frames`: 0, 76, 152, ... (the last one is padded to 81). */
export function windowStarts(frames: number) {
  const starts = [0]
  while (starts[starts.length - 1] + WINDOW < frames) starts.push(starts[starts.length - 1] + WINDOW - OVERLAP)
  return starts
}

/** Frames the padded clip must have so the last window has 81. */
export function paddedLength(frames: number) {
  const starts = windowStarts(frames)
  return starts[starts.length - 1] + WINDOW
}

/** Working-clip frames for a trim of `seconds` (what Prepare makes, before it is measured). */
export function framesFor(seconds: number) {
  return Math.round(seconds * WORK_FPS)
}

/** Upscale target: the short edge at 720 or 1080, the long edge in proportion (even). */
export function upscaleSize(width: number, height: number, resolution: "720p" | "1080p") {
  const short = resolution === "1080p" ? 1080 : 720
  const scale = short / Math.min(width, height)
  const even = (value: number) => Math.round(value / 2) * 2
  return { width: even(width * scale), height: even(height * scale), scale }
}

/**
 * Frames per upscale job. SeedVR2's ComfyUI job keeps every frame in RAM at the
 * target size: 81 frames at 1872x1080 took the server to 27 GB and the kernel
 * killed it (2026-12-21, with another ComfyUI holding 3 GB). 41 frames at 1080p
 * hold about as many pixels as 81 at 720p.
 */
export function upscaleChunk(resolution: string) {
  return resolution === "1080p" ? 41 : 81
}

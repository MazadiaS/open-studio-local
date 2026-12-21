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

/**
 * Window start frames for a clip of `frames`: 0, 76, 152, ...; the last one
 * is moved back to end on the clip's last frame, so it keeps more of the
 * window before it (see windowKeeps). Padding the last window with its frozen
 * last frame instead made VACE draw a restyle's background as the edge map
 * itself (2026-12-21: 20 real + 61 frozen frames). A clip of up to 81 frames
 * is one window, padded to 81.
 */
export function windowStarts(frames: number) {
  const starts = [0]
  while (starts[starts.length - 1] + WINDOW < frames) starts.push(starts[starts.length - 1] + WINDOW - OVERLAP)
  if (starts.length > 1) starts[starts.length - 1] = frames - WINDOW
  return starts
}

/** Frames each window keeps from the one before (0 for the first): 5, and 5-80 for the last. */
export function windowKeeps(starts: number[]) {
  return starts.map((start, index) => (index ? starts[index - 1] + WINDOW - start : 0))
}

/**
 * Frames per window: 81, or for a clip shorter than that its own length rounded
 * up to Wan's 4k+1 grid (64 frames → 65), so a short clip is not padded with
 * 17 copies of its last frame.
 */
export function windowLength(frames: number) {
  return frames >= WINDOW ? WINDOW : 4 * Math.ceil((Math.max(1, frames) - 1) / 4) + 1
}

/** Frames the clip must have so every window is whole (more than `frames` only for a one-window clip). */
export function paddedLength(frames: number) {
  const starts = windowStarts(frames)
  return Math.max(frames, starts[starts.length - 1] + windowLength(frames))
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

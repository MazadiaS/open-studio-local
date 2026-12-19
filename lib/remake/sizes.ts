import type { Crop, Shot } from "@/lib/remake/types"

/**
 * Frame and size math for Scene Remake. Everything is at 24 fps (H3's rate);
 * shot boundaries are kept in seconds and turned into frames the same way
 * everywhere (round(t * 24)), so cuts land where the original's did with no
 * drift (as ~/turtle-snow/assemble.py does).
 */
export const FPS = 24

/** H3 lengths are 17k+5 frames: n rounded up onto that grid (min 5). */
export function h3Length(frames: number) {
  const n = Math.max(5, Math.round(frames))
  return n + ((((5 - (n % 17)) % 17) + 17) % 17)
}

/** Wan2.2-Animate (motion transfer) works at 16 fps on a 4k+1 frame grid. */
export const WAN_FPS = 16

/** Wan's length grid is 4k+1 frames; the preprocess nodes pad pose/face/background up to it. */
export function wanLength(frames: number) {
  return (frames - 1) % 4 === 0 ? frames : frames + (4 - ((frames - 1) % 4))
}

/** Frames a shot covers in the final cut. */
export function shotFrames(shot: Pick<Shot, "start" | "end">) {
  return Math.round(shot.end * FPS) - Math.round(shot.start * FPS)
}

/** Longest shot one H3 clip is asked to cover; Analyze splits longer ones. */
export const MAX_SHOT_SECONDS = 10

const snap32 = (value: number) => Math.max(256, Math.round(value / 32) * 32)

/**
 * "Match source": the picture area's shape with the short edge at 544 (H3's
 * draft size, as 1280x544 in ~/reel-match-h3), both sides on the 32-pixel
 * grid, never above H3's 1344x768 (a very wide picture gets a shorter edge).
 */
export function matchSourceSize(crop: Pick<Crop, "w" | "h">) {
  const aspect = crop.w / crop.h
  const landscape = aspect >= 1
  const ratio = landscape ? aspect : 1 / aspect
  let short = 544
  let long = snap32(short * ratio)
  if (long > 1344) {
    long = 1344
    short = snap32(long / ratio)
  }
  if (short > 768) short = 768
  return landscape ? { width: long, height: short } : { width: short, height: long }
}

/**
 * 1080p (two-pass, the app's existing path): the first pass at half size on
 * the 32 grid, H3's latent upscaler to twice that. The width (or height for
 * portrait) lands on 1920; Assemble crops back to the picture's shape.
 */
export function twoPassRemakeSizes(crop: Pick<Crop, "w" | "h">) {
  const aspect = crop.w / crop.h
  const first =
    aspect >= 1
      ? { width: 960, height: snap32(960 / aspect) }
      : { width: snap32(960 * aspect), height: 960 }
  return { first, full: { width: first.width * 2, height: first.height * 2 } }
}

/** "00:01.017" (as in the H3 prompt format). */
export function clock(seconds: number) {
  const s = Math.max(0, seconds)
  const minutes = Math.floor(s / 60)
  const rest = s - minutes * 60
  return `${String(minutes).padStart(2, "0")}:${rest.toFixed(3).padStart(6, "0")}`
}

/** "8.708" → "08.708" (shot end in the [Shot 1] header, as in the reference prompts). */
export function shortClock(seconds: number) {
  const s = Math.max(0, seconds)
  return s >= 60 ? clock(s) : s.toFixed(3).padStart(6, "0")
}

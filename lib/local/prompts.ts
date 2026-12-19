import { lookDirection } from "@/lib/local/presets"
import { getPreset } from "@/lib/presets"
import type {
  CinemaSettings,
  LipsyncSettings,
  MarketingSettings,
  VideoSettings,
} from "@/lib/generation"
import {
  CINEMA_APERTURES,
  CINEMA_CAMERAS,
  CINEMA_FOCALS,
  CINEMA_GENRES,
  CINEMA_LENSES,
  CINEMA_LIGHTING,
  CINEMA_MOVEMENTS,
  LIPSYNC_DELIVERIES,
  LIPSYNC_VOICES,
  findChoice,
  getAdFormat,
} from "@/lib/studios"

/**
 * The text H3 gets for each studio. Upstream had a director LLM rewrite these;
 * there is no local LLM here, so the picks are added as plain directions (the
 * fallback upstream used when its director step failed).
 */

/**
 * Create Video: the prompt, then the camera preset's direction, then the
 * style and genre presets. The video page shows this text before Generate.
 */
export function videoPrompt(
  settings: Pick<VideoSettings, "prompt" | "preset" | "genre" | "style">
) {
  return [
    settings.prompt.trim(),
    getPreset(settings.preset)?.direction,
    lookDirection(settings.genre, settings.style),
  ]
    .filter((part): part is string => Boolean(part))
    .join("\n\n")
}

/** Cinema Studio: the scene, then each rig pick that is not on Auto. */
export function cinemaPrompt(settings: CinemaSettings) {
  const rig = [
    findChoice(CINEMA_GENRES, settings.genre),
    findChoice(CINEMA_CAMERAS, settings.camera),
    findChoice(CINEMA_LENSES, settings.lens),
    findChoice(CINEMA_FOCALS, settings.focal),
    findChoice(CINEMA_APERTURES, settings.aperture),
    findChoice(CINEMA_MOVEMENTS, settings.movement),
    findChoice(CINEMA_LIGHTING, settings.lighting),
  ].flatMap((choice) => (choice?.direction ? [choice.direction] : []))
  return [settings.prompt, ...rig].join("\n\n")
}

/** Lipsync Studio: upstream's performance direction, unchanged. */
export function lipsyncPrompt(settings: LipsyncSettings) {
  const voice = findChoice(LIPSYNC_VOICES, settings.voice)!
  const delivery = findChoice(LIPSYNC_DELIVERIES, settings.delivery)!
  const line = settings.prompt.replaceAll('"', "'")

  return `The person in the image looks into the camera and says, in ${voice.direction}, ${delivery.direction}: "${line}" Their lips match every word. Natural blinking, small head movements and a fitting expression. The face, clothing and background stay exactly as in the image. Locked-off camera, one take, no cuts, no captions, no music.`
}

/**
 * Marketing Studio: the format's direction around the product in the first
 * frame. H3 fl2va takes no reference images, so only the first photo is used.
 */
export function marketingPrompt(settings: MarketingSettings) {
  const format = getAdFormat(settings.format)!
  return `${format.direction} The product is exactly the one in the first frame: same shape, colours, label and logo. ${settings.prompt}`.trim()
}

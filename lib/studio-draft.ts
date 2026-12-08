"use client"

/**
 * What Explore picked for a studio before opening it. Like the video preset
 * in `lib/video-draft.ts`, it lives outside React because Explore and the
 * studio are different routes; the studio reads it once, as it mounts.
 */
const picks: { genre?: string; format?: string } = {}

export function pickGenre(id: string) {
  picks.genre = id
}

export function pickedGenre() {
  return picks.genre
}

export function pickFormat(id: string) {
  picks.format = id
}

export function pickedFormat() {
  return picks.format
}

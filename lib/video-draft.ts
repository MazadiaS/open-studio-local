"use client"

import { useSyncExternalStore } from "react"

import { DEFAULT_PRESET, getPreset } from "@/lib/presets"

/**
 * The preset chosen for the next video. It lives outside React because the
 * control rail and the preset picker are different routes that share it.
 */
let slug = DEFAULT_PRESET.slug
const listeners = new Set<() => void>()

export function selectPreset(next: string) {
  slug = next
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useSelectedPreset() {
  const current = useSyncExternalStore(
    subscribe,
    () => slug,
    () => DEFAULT_PRESET.slug
  )
  return getPreset(current) ?? DEFAULT_PRESET
}

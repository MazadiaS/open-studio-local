"use client"

import { useEffect, useState } from "react"

/** What /api/gpu reports about the shared ComfyUI. */
export type GpuStatus = {
  online: boolean
  running: number
  pending: number
  ours: number
  /** The H3 latent upscaler (needed for 1080p) is installed. */
  upscaler: boolean
}

/** Polls /api/gpu; undefined until the first answer. */
export function useGpuStatus(everyMs = 10_000) {
  const [status, setStatus] = useState<GpuStatus>()

  useEffect(() => {
    let stopped = false
    async function load() {
      try {
        const response = await fetch("/api/gpu")
        if (!stopped && response.ok) setStatus(await response.json())
      } catch {
        // Offline; keep what is shown.
      }
    }
    void load()
    const timer = setInterval(load, everyMs)
    return () => {
      stopped = true
      clearInterval(timer)
    }
  }, [everyMs])

  return status
}

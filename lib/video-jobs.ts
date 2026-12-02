"use client"

import { useSyncExternalStore } from "react"

import type { VideoSettings } from "@/lib/video-model"

export type VideoJob = VideoSettings & {
  id: string
  createdAt: number
  /** The `generate-video` Trigger.dev run doing the work. */
  runId: string
  /** Lets this browser read that run, and nothing else. */
  publicAccessToken: string
  status: "pending" | "completed" | "error"
  /** Provider-hosted URL. It expires, so it is not a permanent home. */
  videoUrl?: string
  error?: string
}

const STORAGE_KEY = "openstudio:video-jobs"
const EMPTY: VideoJob[] = []

let jobs: VideoJob[] = EMPTY
let loaded = false
const listeners = new Set<() => void>()

function setJobs(next: VideoJob[]) {
  jobs = next
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  } catch {
    // Storage can be unavailable or full; the jobs still live in memory.
  }
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  if (!loaded) {
    loaded = true
    try {
      const stored: VideoJob[] = JSON.parse(
        localStorage.getItem(STORAGE_KEY) ?? "[]"
      )
      // Pending jobs saved before generations moved to Trigger.dev have no
      // run to follow.
      jobs = stored.map((job) =>
        job.status === "pending" && !job.runId
          ? {
              ...job,
              status: "error",
              error: "This generation can no longer be tracked.",
            }
          : job
      )
    } catch {
      jobs = EMPTY
    }
  }
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** The video generations started from this browser, newest first. */
export function useVideoJobs() {
  return useSyncExternalStore(
    subscribe,
    () => jobs,
    () => EMPTY
  )
}

/** Starts a generation. Rejects with a readable message if it cannot start. */
export async function startVideoJob(settings: VideoSettings) {
  const response = await fetch("/api/video", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(settings),
  })
  const result: {
    runId?: string
    publicAccessToken?: string
    error?: string
  } = await response.json().catch(() => ({}))

  if (!response.ok || !result.runId || !result.publicAccessToken) {
    throw new Error(result.error ?? "Could not start the generation.")
  }

  setJobs([
    {
      ...settings,
      id: crypto.randomUUID(),
      createdAt: Date.now(),
      runId: result.runId,
      publicAccessToken: result.publicAccessToken,
      status: "pending",
    },
    ...jobs,
  ])
}

/** Records how a pending job ended. */
export function settleVideoJob(
  id: string,
  outcome:
    | { status: "completed"; videoUrl: string }
    | { status: "error"; error: string }
) {
  setJobs(jobs.map((job) => (job.id === id ? { ...job, ...outcome } : job)))
}

export function removeVideoJob(id: string) {
  setJobs(jobs.filter((job) => job.id !== id))
}

"use client"

import { useSyncExternalStore } from "react"

import type { VideoSettings, VideoStatusResponse } from "@/lib/video-model"

export type VideoJob = VideoSettings & {
  id: string
  createdAt: number
  /** Opaque AI SDK reference used to check on the generation. */
  operation: unknown
  status: "pending" | "completed" | "error"
  /** Provider-hosted URL. It expires, so it is not a permanent home. */
  videoUrl?: string
  error?: string
}

const STORAGE_KEY = "openstudio:video-jobs"
const POLL_INTERVAL_MS = 5000
const EMPTY: VideoJob[] = []

let jobs: VideoJob[] = EMPTY
let loaded = false
let pollTimer: ReturnType<typeof setTimeout> | null = null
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

function updateJob(id: string, patch: Partial<VideoJob>) {
  setJobs(jobs.map((job) => (job.id === id ? { ...job, ...patch } : job)))
}

async function checkJob(job: VideoJob) {
  try {
    const response = await fetch("/api/video/status", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ operation: job.operation }),
    })
    // A failed check is retried on the next tick rather than failing the job.
    if (!response.ok) return

    const result: VideoStatusResponse = await response.json()
    if (result.status === "completed") {
      updateJob(job.id, { status: "completed", videoUrl: result.url })
    } else if (result.status === "error") {
      updateJob(job.id, { status: "error", error: result.error })
    }
  } catch {
    // Network hiccup; try again on the next tick.
  }
}

function schedulePoll() {
  if (pollTimer || !jobs.some((job) => job.status === "pending")) return

  pollTimer = setTimeout(async () => {
    await Promise.all(
      jobs.filter((job) => job.status === "pending").map(checkJob)
    )
    pollTimer = null
    schedulePoll()
  }, POLL_INTERVAL_MS)
}

function subscribe(listener: () => void) {
  if (!loaded) {
    loaded = true
    try {
      jobs = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]")
    } catch {
      jobs = EMPTY
    }
  }
  listeners.add(listener)
  schedulePoll()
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
  const result: { operation?: unknown; error?: string } = await response
    .json()
    .catch(() => ({}))

  if (!response.ok || result.operation == null) {
    throw new Error(result.error ?? "Could not start the generation.")
  }

  setJobs([
    {
      ...settings,
      id: crypto.randomUUID(),
      createdAt: Date.now(),
      operation: result.operation,
      status: "pending",
    },
    ...jobs,
  ])
  schedulePoll()
}

export function removeVideoJob(id: string) {
  setJobs(jobs.filter((job) => job.id !== id))
}

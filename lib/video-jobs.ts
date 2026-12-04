"use client"

import { useEffect, useSyncExternalStore } from "react"
import { useAuth } from "@clerk/nextjs"

import type { VideoJob } from "@/lib/video-job"
import type { VideoSettings } from "@/lib/video-model"

export type { VideoJob }

const EMPTY: VideoJob[] = []

let jobs: VideoJob[] = EMPTY
const listeners = new Set<() => void>()

function setJobs(next: VideoJob[]) {
  jobs = next
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Only the latest load may write, so a slow one cannot undo a newer one. */
let latestLoad = 0

/** Reloads the signed-in user's generations from the server. */
export async function refreshVideoJobs() {
  const load = ++latestLoad
  try {
    const response = await fetch("/api/video")
    if (!response.ok) return
    const result: { jobs: VideoJob[] } = await response.json()
    if (load === latestLoad) setJobs(result.jobs)
  } catch {
    // Offline or interrupted; the jobs already shown stay as they are.
  }
}

/** The signed-in user's video generations, newest first. */
export function useVideoJobs() {
  const { userId } = useAuth()

  useEffect(() => {
    if (userId) {
      void refreshVideoJobs()
    } else {
      latestLoad++
      setJobs(EMPTY)
    }
  }, [userId])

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
  const result: { job?: VideoJob; error?: string } = await response
    .json()
    .catch(() => ({}))

  if (!response.ok || !result.job) {
    throw new Error(result.error ?? "Could not start the generation.")
  }

  latestLoad++
  setJobs([result.job, ...jobs])
}

/** Deletes a generation and its video. A pending one still runs to the end. */
export async function removeVideoJob(id: string) {
  latestLoad++
  setJobs(jobs.filter((job) => job.id !== id))

  const response = await fetch(`/api/video/${id}`, { method: "DELETE" }).catch(
    () => null
  )
  // Put it back if the server still has it.
  if (!response?.ok) void refreshVideoJobs()
}

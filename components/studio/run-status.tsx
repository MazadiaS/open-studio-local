"use client"

import { useEffect } from "react"

import type { Job } from "@/lib/generation"
import { refreshJobs } from "@/lib/jobs"

export type RunState = {
  /** The step the worker last reported, if it has reported one. */
  step?: string
  /** The live connection dropped; the run itself may still be going. */
  lost: boolean
}

/** How often a pending job is checked on. */
const POLL_MS = 4000

/**
 * Follows a pending job and hands its state to `children`. Local edition:
 * the worker runs in the app server, so following a job is reloading the
 * jobs of its kind until it is no longer pending.
 */
export function RunStatus({
  job,
  children,
}: {
  job: Job
  children: (state: RunState) => React.ReactNode
}) {
  const kind = job.settings.kind

  useEffect(() => {
    const timer = setInterval(() => void refreshJobs(kind), POLL_MS)
    return () => clearInterval(timer)
  }, [kind])

  return children({ step: job.step, lost: false })
}

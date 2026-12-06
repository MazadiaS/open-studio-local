"use client"

import { useEffect } from "react"
import { useRealtimeRun } from "@trigger.dev/react-hooks"

import type { Job } from "@/lib/generation"
import { settleJobs } from "@/lib/jobs"

export type RunState = {
  /** The step the task last reported, if it has reported one. */
  step?: string
  /** The live connection dropped; the run itself may still be going. */
  lost: boolean
}

/**
 * Follows a pending job's Trigger.dev run live and hands its state to
 * `children`. The server records how the run ends, so once it is over the
 * jobs and the balance are simply loaded again.
 */
export function RunStatus({
  job,
  children,
}: {
  job: Job
  children: (state: RunState) => React.ReactNode
}) {
  const { run, error } = useRealtimeRun(job.runId, {
    accessToken: job.publicAccessToken,
    enabled: Boolean(job.runId && job.publicAccessToken),
    skipColumns: ["payload"],
  })
  const finished = Boolean(run?.finishedAt)
  const kind = job.settings.kind

  useEffect(() => {
    if (finished) settleJobs(kind)
  }, [finished, kind])

  const step = run?.metadata?.step
  return children({
    step: typeof step === "string" ? step : undefined,
    lost: Boolean(error) || !job.runId || !job.publicAccessToken,
  })
}

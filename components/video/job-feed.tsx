"use client"

import { useEffect } from "react"
import { useRealtimeRun } from "@trigger.dev/react-hooks"
import { DownloadIcon, Trash2Icon, TriangleAlertIcon } from "lucide-react"

import { Button, buttonVariants } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { GenerationMeta } from "@/components/video/generation-meta"
import {
  refreshVideoJobs,
  removeVideoJob,
  useVideoJobs,
  type VideoJob,
} from "@/lib/video-jobs"
import { VIDEO_MODEL_NAME } from "@/lib/video-model"
import { cn } from "@/lib/utils"
import type { generateVideoTask } from "@/src/trigger/generate-video"

const frameClass =
  "relative flex h-122 min-w-0 flex-1 flex-col items-center justify-center gap-4.5 overflow-clip rounded-xl border bg-origin-border"

function JobFrame({ job }: { job: VideoJob }) {
  if (job.status === "completed" && job.videoUrl) {
    return (
      <div className={cn(frameClass, "bg-black")}>
        <video
          src={job.videoUrl}
          controls
          playsInline
          aria-label={job.prompt}
          className="size-full object-contain"
        />
        <a
          href={`${job.videoUrl}?download`}
          aria-label="Download"
          className={cn(
            buttonVariants({ variant: "secondary", size: "icon" }),
            "absolute top-3 right-3 rounded-md bg-background/60"
          )}
        >
          <DownloadIcon />
        </a>
      </div>
    )
  }

  if (job.status === "error") {
    return <FailedFrame message={job.error} />
  }

  if (!job.runId || !job.publicAccessToken) {
    return <FailedFrame message="This generation can no longer be tracked." />
  }

  return (
    <PendingFrame
      runId={job.runId}
      publicAccessToken={job.publicAccessToken}
    />
  )
}

function FailedFrame({ message }: { message?: string }) {
  return (
    <div className={cn(frameClass, "bg-card px-8 text-center")}>
      <TriangleAlertIcon aria-hidden="true" className="size-9 text-destructive" />
      <div className="flex flex-col items-center gap-1.5">
        <p className="font-heading text-lg/5.5 font-bold tracking-[-0.01em] uppercase">
          Generation failed
        </p>
        <p className="max-w-md text-[13px]/4.75 text-muted-foreground">
          {message}
        </p>
      </div>
    </div>
  )
}

/**
 * Follows the job's Trigger.dev run live. The server records how it ends, so
 * once the run is over the jobs are simply loaded again.
 */
function PendingFrame({
  runId,
  publicAccessToken,
}: {
  runId: string
  publicAccessToken: string
}) {
  const { run, error } = useRealtimeRun<typeof generateVideoTask>(runId, {
    accessToken: publicAccessToken,
    skipColumns: ["payload"],
  })
  const finished = Boolean(run?.finishedAt)

  useEffect(() => {
    if (finished) void refreshVideoJobs()
  }, [finished])

  // The run itself may still be going, so the job stays pending and is
  // followed again on the next visit.
  if (error) {
    return (
      <FailedFrame message="Lost the connection to this generation. Reload to check on it again." />
    )
  }

  return (
    <div
      className={frameClass}
      style={{
        backgroundImage:
          "radial-gradient(ellipse 60% 70% at 50% 45% in oklab, #D1FE171A 0%, #D1FE1700 70%), linear-gradient(in oklab 135deg, #1A1B1F 0%, #141518 100%)",
      }}
    >
      <Spinner className="size-11 text-primary" />
      <div className="flex flex-col items-center gap-1.5">
        <p className="font-heading text-lg/5.5 font-bold tracking-[-0.01em] uppercase">
          Generating your video
        </p>
        <p className="text-[13px]/4 text-muted-foreground">
          This can take a few minutes. You can keep creating.
        </p>
      </div>
    </div>
  )
}

/** The signed-in user's generations, shown at the top of the history feed. */
export function JobFeed() {
  const jobs = useVideoJobs()

  return jobs.map((job) => (
    <li key={job.id} className="flex shrink-0 gap-4">
      <JobFrame job={job} />
      <div className="flex w-37.5 shrink-0 flex-col justify-between gap-2.5">
        <GenerationMeta
          model={VIDEO_MODEL_NAME}
          specs={[job.resolution, `${job.duration}s`, job.aspectRatio]}
          timestamp={new Date(job.createdAt).toLocaleString(undefined, {
            dateStyle: "medium",
            timeStyle: "short",
          })}
          status={
            job.status === "pending" && (
              <p className="flex items-center gap-1.5 text-xs/4 font-semibold text-primary">
                <span className="size-1.5 rounded-full bg-primary" />
                In progress
              </p>
            )
          }
        />
        <p className="line-clamp-6 text-xs/4.5 text-muted-foreground">
          {job.prompt}
        </p>
        {/* Removing a pending job discards it; the generation still runs. */}
        <Button
          variant="secondary"
          size="sm"
          onClick={() => removeVideoJob(job.id)}
          className="mt-auto mb-1.5 self-start rounded-md text-xs font-semibold"
        >
          <Trash2Icon data-icon="inline-start" />
          Remove
        </Button>
      </div>
    </li>
  ))
}

"use client"

import { useState } from "react"
import { CheckIcon, DownloadIcon, PlayIcon, TriangleAlertIcon } from "lucide-react"

import { buttonVariants } from "@/components/ui/button"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty"
import { Spinner } from "@/components/ui/spinner"
import { ScrollArea } from "@/components/ui/scroll-area"
import { JobMeta } from "@/components/studio/job-meta"
import { MediaViewer } from "@/components/studio/media-viewer"
import { RunStatus } from "@/components/studio/run-status"
import { EDIT_MODES, EDIT_STEPS, getVideoModel } from "@/lib/catalog"
import { editDuration, type Job } from "@/lib/generation"
import { useJobs } from "@/lib/jobs"
import { getGenre, getStyle } from "@/lib/local/presets"
import { getPreset } from "@/lib/presets"
import { cn } from "@/lib/utils"

const frameClass =
  "relative flex h-122 min-w-0 flex-1 flex-col max-sm:h-72 max-sm:flex-none items-center justify-center gap-7 overflow-clip rounded-xl border bg-card"

function FailedFrame({ message }: { message?: string }) {
  return (
    <div className={cn(frameClass, "gap-4.5 px-8 text-center")}>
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

/** The edit workflow's steps, with the ones already done checked off. */
function Steps({ current }: { current?: string }) {
  const active = Math.max(0, EDIT_STEPS.indexOf(current as (typeof EDIT_STEPS)[number]))

  return (
    <ol className="flex w-75 flex-col gap-3.5 text-sm">
      {EDIT_STEPS.map((step, index) => (
        <li
          key={step}
          aria-current={index === active ? "step" : undefined}
          className={cn(
            "flex items-center gap-3",
            index < active && "text-soft",
            index === active && "font-semibold",
            index > active && "text-faint"
          )}
        >
          <span
            className={cn(
              "flex size-5.5 shrink-0 items-center justify-center rounded-full border-2",
              index < active && "border-primary bg-primary text-primary-foreground",
              index === active && "border-primary",
              index > active && "border-raised"
            )}
          >
            {index < active && <CheckIcon aria-hidden="true" className="size-3" strokeWidth={3.5} />}
            {index === active && <span className="size-2 rounded-full bg-primary" />}
          </span>
          {step}
        </li>
      ))}
    </ol>
  )
}

function PendingFrame({ job }: { job: Job }) {
  const settings = job.settings

  return (
    <RunStatus job={job}>
      {({ step, lost }) =>
        lost ? (
          <div className={cn(frameClass, "px-8 text-center")}>
            <p className="max-w-md text-[13px]/4.75 text-muted-foreground">
              Lost the connection to this generation. Reload to check on it again.
            </p>
          </div>
        ) : (
          <div className={frameClass}>
            {settings.kind !== "video-edit" && (
              <Spinner className="size-11 text-primary" />
            )}
            <div className="flex flex-col items-center gap-1.5">
              <p className="font-heading text-lg/5.5 font-bold tracking-[-0.01em] uppercase">
                {settings.kind === "video-edit"
                  ? settings.mode === "motion"
                    ? "Transferring the motion"
                    : "Swapping the element"
                  : (step ?? "Starting")}
              </p>
              <p className="text-[13px]/4 text-muted-foreground">
                This takes a few minutes. You can keep creating.
              </p>
            </div>
            {settings.kind === "video-edit" && <Steps current={step} />}
          </div>
        )
      }
    </RunStatus>
  )
}

function JobFrame({ job }: { job: Job }) {
  const [viewing, setViewing] = useState<number | null>(null)
  const output = job.outputs[0]

  if (job.status === "completed" && output) {
    return (
      <div className={cn(frameClass, "group bg-black")}>
        <button
          type="button"
          aria-label="Open video"
          onClick={() => setViewing(0)}
          className="absolute inset-0 flex items-center justify-center outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
        >
          {/* The first frame as a still; the viewer does the playing. */}
          <video
            src={`${output.url}#t=0.1`}
            preload="metadata"
            muted
            playsInline
            tabIndex={-1}
            aria-hidden="true"
            className="pointer-events-none size-full object-contain"
          />
          <span className="absolute flex size-16 items-center justify-center rounded-full bg-background/55 backdrop-blur-sm transition-transform group-hover:scale-105">
            <PlayIcon className="size-6 translate-x-0.5 fill-current" />
          </span>
        </button>
        <MediaViewer job={job} index={viewing} onIndexChange={setViewing} />
        <a
          href={`${output.url}&download`}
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

  if (job.status === "error") return <FailedFrame message={job.error} />

  return <PendingFrame job={job} />
}

function describe(job: Job) {
  const settings = job.settings

  if (settings.kind === "video") {
    const preset = getPreset(settings.preset)
    return {
      title: getVideoModel(settings.model)?.name ?? settings.model,
      specs: [
        settings.resolution,
        `${settings.duration}s`,
        settings.aspectRatio,
        ...(preset && preset.direction ? [preset.name] : []),
        ...[getGenre(settings.genre), getStyle(settings.style)].flatMap((look) =>
          look && look.id !== "none" ? [look.name] : []
        ),
      ],
    }
  }
  if (settings.kind === "video-edit") {
    return {
      title: EDIT_MODES.find((mode) => mode.id === settings.mode)!.name,
      specs: [settings.resolution, `${editDuration(settings.clipDuration)}s`],
    }
  }
  return { title: "", specs: [] }
}

/** The organization's videos of one kind, newest first. */
export function JobFeed({ kind }: { kind: "video" | "video-edit" }) {
  const jobs = useJobs(kind)

  if (jobs.length === 0) {
    return (
      <Empty className="flex-1">
        <EmptyHeader>
          <EmptyTitle className="font-heading font-bold uppercase">
            Nothing here yet
          </EmptyTitle>
          <EmptyDescription>
            {kind === "video"
              ? "Videos your organization generates show up here."
              : "Clips your organization edits show up here."}
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }

  return (
    <ScrollArea className="min-h-0 flex-1">
      <ul className="flex flex-col gap-4 px-4 pb-4">
        {jobs.map((job) => (
          <li key={job.id} className="flex shrink-0 gap-4 max-sm:flex-col max-sm:gap-3">
            <JobFrame job={job} />
            <JobMeta job={job} {...describe(job)} />
          </li>
        ))}
      </ul>
    </ScrollArea>
  )
}

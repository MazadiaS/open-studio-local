"use client"

import { useState } from "react"
import { DownloadIcon, PlayIcon, Trash2Icon, TriangleAlertIcon } from "lucide-react"

import { MediaViewer } from "@/components/studio/media-viewer"
import { RunStatus } from "@/components/studio/run-status"
import { Button, buttonVariants } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import type { Job } from "@/lib/generation"
import { removeJob, useJobs } from "@/lib/jobs"
import { describeStudioJob, isStudioSettings } from "@/lib/studio-jobs"
import { CINEMA_STEPS, MARKETING_STEPS, type StudioSlug } from "@/lib/studios"
import { cn } from "@/lib/utils"

/** The studios whose task works in named steps. */
const STEPS: Partial<Record<StudioSlug, readonly string[]>> = {
  cinema: CINEMA_STEPS,
  marketing: MARKETING_STEPS,
}

const cardClass =
  "group relative flex h-57.5 flex-col overflow-clip rounded-xl border bg-card"

function RemoveButton({ job }: { job: Job }) {
  return (
    <Button
      variant="secondary"
      size="icon"
      aria-label="Remove"
      onClick={() => removeJob(job.settings.kind, job.id)}
      className="absolute top-2.5 right-2.5 rounded-md bg-background/60"
    >
      <Trash2Icon />
    </Button>
  )
}

function Card({ job }: { job: Job }) {
  const [viewing, setViewing] = useState<number | null>(null)
  const output = job.outputs[0]
  const { title, specs } = isStudioSettings(job.settings)
    ? describeStudioJob(job.settings)
    : { title: "", specs: [] }

  if (job.status === "error") {
    return (
      <li className={cn(cardClass, "items-center justify-center gap-3 px-6 text-center")}>
        <TriangleAlertIcon aria-hidden="true" className="size-7 text-destructive" />
        <p className="line-clamp-4 text-[13px]/4.75 text-muted-foreground">
          {job.error} Your credits were refunded.
        </p>
        <RemoveButton job={job} />
      </li>
    )
  }

  if (job.status === "pending" || !output) {
    const steps = STEPS[job.settings.kind as StudioSlug]

    return (
      <li className={cn(cardClass, "items-center justify-center gap-3 px-6 text-center")}>
        <RunStatus job={job}>
          {({ step, lost }) => {
            const at = steps && step ? steps.indexOf(step) : -1
            return (
              <>
                {!lost && <Spinner className="size-9 text-primary" />}
                <div className="flex flex-col items-center gap-1">
                  <p className="font-heading text-sm/4.5 font-bold uppercase">
                    {lost ? "Lost the connection" : (step ?? "Starting")}
                  </p>
                  <p className="text-xs/4 text-muted-foreground">
                    {lost
                      ? "Reload to check on it again."
                      : steps && at >= 0
                        ? `Step ${at + 1} of ${steps.length} · a few minutes`
                        : "This takes a few minutes."}
                  </p>
                </div>
              </>
            )
          }}
        </RunStatus>
        <RemoveButton job={job} />
      </li>
    )
  }

  return (
    <li className={cn(cardClass, "bg-black")}>
      <button
        type="button"
        aria-label={`Open ${title}`}
        onClick={() => setViewing(0)}
        className="absolute inset-0 flex flex-col justify-end gap-1.5 p-3 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
      >
        {/* The first frame as a still; the viewer does the playing. */}
        <video
          src={`${output.url}#t=0.1`}
          preload="metadata"
          muted
          playsInline
          tabIndex={-1}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 size-full object-cover"
        />
        <span className="absolute inset-x-0 bottom-0 h-3/5 bg-linear-to-b from-transparent to-background/90" />
        <span className="absolute top-1/2 left-1/2 flex size-12 -translate-1/2 items-center justify-center rounded-full bg-background/55 opacity-0 backdrop-blur-sm transition-opacity group-hover:opacity-100">
          <PlayIcon className="size-4.5 translate-x-0.5 fill-current" />
        </span>
        <span className="relative text-[13px]/4 font-semibold">{title}</span>
        <span className="relative truncate text-[11px]/3.5 text-soft">
          {specs.join(" · ")}
        </span>
      </button>
      <MediaViewer job={job} index={viewing} onIndexChange={setViewing} />
      <a
        href={`${output.url}&download`}
        aria-label="Download"
        className={cn(
          buttonVariants({ variant: "secondary", size: "icon" }),
          "absolute top-2.5 right-2.5 rounded-md bg-background/60 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100"
        )}
      >
        <DownloadIcon />
      </a>
    </li>
  )
}

/** What the organization has made in a studio, newest first, as a grid. */
export function StudioGenerations({
  kind,
  title,
  unit,
  empty,
}: {
  kind: StudioSlug
  /** Heading above the grid; left out when a tab already names it. */
  title?: string
  /** What one generation is called here: "shot", "ad", "video". */
  unit: string
  empty: string
}) {
  const jobs = useJobs(kind)

  return (
    <section className="flex w-full flex-col gap-3">
      {title && (
        <div className="flex items-baseline gap-2.5">
          <h2 className="font-heading text-lg/5.5 font-bold uppercase">{title}</h2>
          <p className="text-[13px]/4 text-faint">
            {jobs.length} {jobs.length === 1 ? unit : `${unit}s`}
          </p>
        </div>
      )}
      {jobs.length === 0 ? (
        <p className="rounded-xl border border-dashed border-input px-4 py-10 text-center text-[13px]/4.75 text-muted-foreground">
          {empty}
        </p>
      ) : (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,16rem),1fr))] gap-3">
          {jobs.map((job) => (
            <Card key={job.id} job={job} />
          ))}
        </ul>
      )}
    </section>
  )
}

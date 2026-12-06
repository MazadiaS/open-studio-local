"use client"

import { Trash2Icon } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { formatCredits } from "@/lib/catalog"
import type { Job } from "@/lib/generation"
import { removeJob } from "@/lib/jobs"
import { cn } from "@/lib/utils"

export function formatTimestamp(createdAt: number) {
  return new Date(createdAt).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  })
}

type JobMetaProps = {
  job: Job
  title: string
  /** Short facts about the job, shown as tags. */
  specs: string[]
  className?: string
}

/** The details column beside each item in a history feed. */
export function JobMeta({ job, title, specs, className }: JobMetaProps) {
  return (
    <div className={cn("flex shrink-0 flex-col gap-2.5 py-1.5 sm:w-37.5", className)}>
      {job.status === "pending" && (
        <p className="flex items-center gap-1.5 text-xs/4 font-semibold text-primary">
          <span className="size-1.5 rounded-full bg-primary" />
          In progress
        </p>
      )}
      <p className="text-[13px]/4 font-semibold">{title}</p>
      <ul className="flex flex-wrap gap-1.5">
        {[...specs, formatCredits(job.credits)].map((spec) => (
          <li key={spec}>
            <Badge
              variant="secondary"
              className="h-6 rounded-sm bg-muted px-2 text-[11px] text-soft"
            >
              {spec}
            </Badge>
          </li>
        ))}
      </ul>
      <p className="text-xs/4 text-faint">{formatTimestamp(job.createdAt)}</p>
      {job.settings.prompt && (
        <p className="line-clamp-6 text-xs/4.5 text-muted-foreground">
          {job.settings.prompt}
        </p>
      )}
      {/* Removing a pending job discards it; the generation still runs. */}
      <Button
        variant="secondary"
        size="sm"
        onClick={() => removeJob(job.settings.kind, job.id)}
        className="mt-auto self-start rounded-md text-xs font-semibold"
      >
        <Trash2Icon data-icon="inline-start" />
        Remove
      </Button>
    </div>
  )
}

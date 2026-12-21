"use client"

import { CheckIcon } from "lucide-react"

import type { RecastView, Task } from "@/lib/recast/types"
import { cn } from "@/lib/utils"

/** The parts of a recast the member edits in the editor; saved with PATCH. */
export type Draft = Pick<
  RecastView,
  | "title"
  | "trim"
  | "mode"
  | "prompt"
  | "style"
  | "styleRef"
  | "scene"
  | "structure"
  | "resolution"
  | "versions"
  | "consent"
  | "cast"
> & {
  /** Targets without their masks (the masks are the server's; read them from the recast). */
  targets: Omit<RecastView["targets"][number], "mask">[]
}

export type Edit = (change: (draft: Draft) => void) => void

export function draftOf(recast: RecastView): Draft {
  return {
    title: recast.title,
    trim: { ...recast.trim },
    mode: recast.mode,
    prompt: recast.prompt,
    style: recast.style,
    styleRef: recast.styleRef,
    scene: recast.scene,
    structure: recast.structure,
    resolution: recast.resolution,
    versions: recast.versions,
    consent: recast.consent,
    cast: [...recast.cast],
    targets: recast.targets.map((target) => ({
      id: target.id,
      label: target.label,
      kind: target.kind,
      points: target.points.map((point) => ({ ...point })),
      negative: target.negative.map((point) => ({ ...point })),
      refIds: [...target.refIds],
      prompt: target.prompt,
      engine: target.engine,
    })),
  }
}

export const busy = (task: Task) => task.status === "queued" || task.status === "running"

export const seconds = (value: number) => `${value.toFixed(1)} s`

/** A project file through the file route; `version` busts the browser cache for files that change in place. */
export function fileUrl(id: string, path: string, version?: number, download = false) {
  const query = new URLSearchParams({ path })
  if (version) query.set("v", String(version))
  if (download) query.set("download", "1")
  return `/api/recasts/${id}/file?${query}`
}

export function Section({
  n,
  title,
  done,
  disabled,
  aside,
  children,
}: {
  n: number
  title: string
  done?: boolean
  disabled?: boolean
  aside?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <section className={cn("flex flex-col gap-4 rounded-[18px] border bg-panel p-4 sm:p-5", disabled && "opacity-60")}>
      <h2 className="flex items-center gap-2.5 font-heading text-lg/6 font-bold uppercase">
        <span
          className={cn(
            "flex size-6 items-center justify-center rounded-full text-xs",
            done ? "bg-primary text-primary-foreground" : "bg-secondary"
          )}
        >
          {done ? <CheckIcon className="size-3.5" /> : n}
        </span>
        {title}
        {aside && <span className="ml-auto font-sans text-xs font-normal normal-case">{aside}</span>}
      </h2>
      {children}
    </section>
  )
}

export function PromptPreview({ text, label }: { text: string; label: string }) {
  return (
    <details className="text-[11px]/4">
      <summary className="cursor-pointer text-muted-foreground select-none">{label}</summary>
      <pre className="mt-1 max-h-56 overflow-y-auto rounded-md bg-muted p-2 whitespace-pre-wrap">{text || "(empty)"}</pre>
    </details>
  )
}

/** A small choice chip (toggle button). */
export function Chip({
  active,
  onClick,
  disabled,
  children,
  className,
}: {
  active: boolean
  onClick: () => void
  disabled?: boolean
  children: React.ReactNode
  className?: string
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "rounded-lg border px-2.5 py-1.5 text-left text-xs/4 transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50",
        active ? "border-primary bg-primary/10 text-foreground" : "bg-card text-muted-foreground hover:text-foreground",
        className
      )}
    >
      {children}
    </button>
  )
}

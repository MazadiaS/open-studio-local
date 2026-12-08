"use client"

import { useState } from "react"
import { DownloadIcon, MinusIcon, PlusIcon, Trash2Icon, TriangleAlertIcon } from "lucide-react"

import { GenerateButton } from "@/components/studio/generate-button"
import { MediaViewer } from "@/components/studio/media-viewer"
import { OptionSelect } from "@/components/studio/option-select"
import { RunStatus } from "@/components/studio/run-status"
import { UploadSlot } from "@/components/studio/upload-slot"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { ScrollArea } from "@/components/ui/scroll-area"
import {
  IMAGE_ASPECT_RATIOS,
  IMAGE_MAX_COUNT,
  IMAGE_MODELS,
  getImageModel,
  toCredits,
  type ImageAspectRatio,
} from "@/lib/catalog"
import type { ImageSettings, Job } from "@/lib/generation"
import { removeJob, useJobs } from "@/lib/jobs"
import type { Upload } from "@/lib/upload"
import { cn } from "@/lib/utils"

// `min-w-0` keeps a tile's contents from widening it past its share of the row.
const tileClass = "relative min-w-0 overflow-clip rounded-[12px] bg-card"

/**
 * Sizes a tile for the justified rows of the gallery. Every tile starts at
 * the row height and grows in proportion to its ratio, so the tiles of a row
 * fill its width at one shared height, whatever their shapes.
 */
function tileStyle(aspectRatio: string) {
  const [width, height] = aspectRatio.split(":").map(Number)
  const ratio = width / height
  return {
    aspectRatio: `${width} / ${height}`,
    flexGrow: ratio,
    flexBasis: `calc(var(--row) * ${ratio})`,
  }
}

function RemoveButton({ job }: { job: Job }) {
  return (
    <Button
      variant="secondary"
      size="icon"
      aria-label="Remove"
      onClick={() => removeJob("image", job.id)}
      className="rounded-md bg-background/60"
    >
      <Trash2Icon />
    </Button>
  )
}

/** One job's tiles: its images, or a placeholder per image while it runs. */
function JobTiles({ job }: { job: Job }) {
  const [viewing, setViewing] = useState<number | null>(null)
  const settings = job.settings as ImageSettings
  const style = tileStyle(settings.aspectRatio)
  const model = getImageModel(settings.model)?.name ?? settings.model

  if (job.status === "error") {
    return (
      <li
        style={style}
        className={cn(tileClass, "flex flex-col items-center justify-center gap-3 border p-6 text-center")}
      >
        <TriangleAlertIcon aria-hidden="true" className="size-7 text-destructive" />
        <p className="text-xs/4.5 text-muted-foreground">
          {job.error} Your credits were refunded.
        </p>
        <RemoveButton job={job} />
      </li>
    )
  }

  if (job.status === "pending") {
    return (
      <RunStatus job={job}>
        {({ lost }) =>
          Array.from({ length: settings.count }, (_, index) => (
            <li
              key={index}
              style={style}
              className={cn(tileClass, "flex flex-col items-center justify-center gap-3 border text-center")}
            >
              {lost ? (
                <p className="px-6 text-xs/4.5 text-muted-foreground">
                  Lost the connection. Reload to check again.
                </p>
              ) : (
                <>
                  <Spinner className="size-9 text-primary" />
                  <p className="font-heading text-sm font-bold uppercase">Generating</p>
                  <p className="text-xs text-muted-foreground">
                    {model} · {settings.aspectRatio}
                  </p>
                </>
              )}
            </li>
          ))
        }
      </RunStatus>
    )
  }

  return job.outputs.map((output, index) => (
    <li key={output.url} style={style} className={cn(tileClass, "group")}>
      <button
        type="button"
        aria-label="Open image"
        onClick={() => setViewing(index)}
        className="size-full cursor-zoom-in outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
      >
        {/* Served through a signed redirect, which the image optimizer cannot follow. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={output.url}
          alt={settings.prompt}
          loading="lazy"
          className="size-full object-cover"
        />
      </button>
      {/* One viewer per job, so stepping stays within its batch. */}
      {index === 0 && (
        <MediaViewer job={job} index={viewing} onIndexChange={setViewing} />
      )}
      <div className="absolute top-2.5 right-2.5 flex gap-1.5 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
        <a
          href={`${output.url}&download`}
          aria-label="Download"
          className={cn(
            buttonVariants({ variant: "secondary", size: "icon" }),
            "rounded-md bg-background/60"
          )}
        >
          <DownloadIcon />
        </a>
        <RemoveButton job={job} />
      </div>
    </li>
  ))
}

/** Create Image: the organization's images, with the prompt bar over them. */
export function ImageStudio() {
  const jobs = useJobs("image")
  const [prompt, setPrompt] = useState("")
  const [modelId, setModelId] = useState(IMAGE_MODELS[0].id)
  const [aspectRatio, setAspectRatio] = useState<ImageAspectRatio>("3:4")
  const [count, setCount] = useState(1)
  const [references, setReferences] = useState<Upload[]>([])

  const model = getImageModel(modelId)!
  const attached = references.slice(0, model.maxReferences)

  const settings: ImageSettings = {
    kind: "image",
    prompt,
    model: model.id,
    aspectRatio,
    count,
    references: attached.map((reference) => reference.key),
  }

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      {jobs.length === 0 ? (
        <Empty className="flex-1 pb-64 sm:pb-48">
          <EmptyHeader>
            <EmptyTitle className="font-heading text-2xl font-bold uppercase">
              Start creating images
            </EmptyTitle>
            <EmptyDescription>
              Describe a scene, character, mood or style. Add a reference image
              to edit it instead.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <ScrollArea className="min-h-0 flex-1">
          <ul className="mx-auto flex w-full max-w-page flex-wrap items-start gap-1.5 px-4 pt-1 pb-72 [--row:130px] sm:pb-56 sm:[--row:240px]">
            {jobs.map((job) => (
              <JobTiles key={job.id} job={job} />
            ))}
            {/* Takes up what is left of the last row, so its tiles keep the row height. */}
            <li aria-hidden="true" className="h-0 grow-[1000]" />
          </ul>
        </ScrollArea>
      )}

      <div className="absolute inset-x-3 bottom-3 mx-auto flex max-w-230 gap-3 rounded-[20px] border border-white/10 bg-card p-3 max-sm:flex-col sm:inset-x-4 sm:bottom-7 sm:gap-3.5 sm:p-3.5 shadow-[0_20px_60px_rgb(0_0_0/60%)]">
        <div className="flex min-w-0 flex-1 flex-col gap-3.5">
          <div className="flex items-start gap-3">
            {attached.map((reference, index) => (
              <UploadSlot
                key={reference.key}
                kind="image"
                label="Reference"
                value={reference}
                onChange={() =>
                  setReferences(references.filter((_, at) => at !== index))
                }
                className="size-14 shrink-0 p-0 [&>span]:hidden"
              />
            ))}
            {attached.length < model.maxReferences && (
              <UploadSlot
                // A fresh slot after each upload.
                key={attached.length}
                kind="image"
                label=""
                value={null}
                onChange={(upload) =>
                  upload && setReferences([...attached, upload])
                }
                className="size-14 shrink-0 gap-0"
              />
            )}
            <Textarea
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
              placeholder={
                attached.length > 0
                  ? "Describe how to change the reference"
                  : "Describe the scene you imagine"
              }
              aria-label="Prompt"
              className="max-h-32 min-h-16 flex-1 resize-none border-0 bg-transparent px-0 py-1 text-sm/5.25 shadow-none placeholder:text-faint focus-visible:ring-0 md:text-sm/5.25 dark:bg-transparent"
            />
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <OptionSelect
              label="Model"
              value={model.id}
              onValueChange={setModelId}
              options={IMAGE_MODELS.map((candidate) => ({
                value: candidate.id,
                label: candidate.name,
                description: candidate.description,
                price: { credits: toCredits(candidate.usdPerImage) },
              }))}
              className="w-auto gap-2 rounded-[9px] border-transparent text-xs data-[size=default]:h-8 dark:bg-secondary"
            />
            <OptionSelect
              label="Aspect ratio"
              value={aspectRatio}
              onValueChange={setAspectRatio}
              options={IMAGE_ASPECT_RATIOS.map((value) => ({ value, label: value }))}
              className="w-auto gap-2 rounded-[9px] border-transparent text-xs data-[size=default]:h-8 dark:bg-secondary"
            />
            <div className="flex h-8 items-center gap-1 rounded-[9px] bg-secondary px-1 text-xs font-semibold">
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label="Fewer images"
                disabled={count <= 1}
                onClick={() => setCount(count - 1)}
              >
                <MinusIcon />
              </Button>
              <span aria-live="polite" className="tabular-nums">
                {count}/{IMAGE_MAX_COUNT}
              </span>
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label="More images"
                disabled={count >= IMAGE_MAX_COUNT}
                onClick={() => setCount(count + 1)}
              >
                <PlusIcon />
              </Button>
            </div>
            {model.maxReferences === 0 && (
              <p className="text-xs text-faint">This model works from a prompt only</p>
            )}
          </div>
        </div>
        <GenerateButton
          tall
          settings={prompt.trim() ? settings : null}
          estimate={toCredits(count * model.usdPerImage)}
          onStarted={() => setPrompt("")}
        />
      </div>
    </div>
  )
}

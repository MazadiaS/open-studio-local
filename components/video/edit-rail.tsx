"use client"

import { useState } from "react"
import Image from "next/image"

import { Rail } from "@/components/studio/studio-layout"
import { GenerateButton } from "@/components/studio/generate-button"
import { UploadSlot } from "@/components/studio/upload-slot"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupTextarea,
} from "@/components/ui/input-group"
import { Label } from "@/components/ui/label"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { RailTabs } from "@/components/video/rail-tabs"
import {
  EDIT_CLIP_SECONDS,
  EDIT_MAX_REFERENCES,
  EDIT_MODES,
  RESOLUTIONS,
  isTwoPass,
  type EditMode,
  type Resolution,
} from "@/lib/catalog"
import type { VideoEditSettings } from "@/lib/generation"
import type { Upload } from "@/lib/upload"
import { cn } from "@/lib/utils"

// 1080p two-pass is for generated clips only.
const resolutions = (Object.keys(RESOLUTIONS) as Resolution[]).filter(
  (resolution) => !isTwoPass(resolution)
)

function checkClip(duration: number | undefined) {
  if (duration === undefined || !Number.isFinite(duration)) {
    return "That clip could not be read."
  }
  if (
    duration < EDIT_CLIP_SECONDS.min - 0.5 ||
    duration > EDIT_CLIP_SECONDS.max + 0.5
  ) {
    return `Use a clip between ${EDIT_CLIP_SECONDS.min} and ${EDIT_CLIP_SECONDS.max} seconds.`
  }
  return null
}

function Step({
  number,
  title,
  hint,
  children,
}: {
  number: number
  title: string
  hint: string
  children: React.ReactNode
}) {
  return (
    <section className="flex shrink-0 flex-col gap-2 rounded-xl border bg-card p-2.5">
      <div className="flex items-center justify-between text-xs/4">
        <h2 className="font-semibold">
          {number} · {title}
        </h2>
        <span className="text-faint">{hint}</span>
      </div>
      {children}
    </section>
  )
}

/**
 * Edit Video: pick a mode, add a reference clip, add the characters or
 * objects to bring in, optionally describe the change, and generate.
 */
export function EditRail() {
  const [mode, setMode] = useState<EditMode>("motion")
  const [clip, setClip] = useState<Upload | null>(null)
  const [references, setReferences] = useState<Upload[]>([])
  const [prompt, setPrompt] = useState("")
  const [resolution, setResolution] = useState<Resolution>("480p")

  const activeMode = EDIT_MODES.find((candidate) => candidate.id === mode)!
  const ready = clip && (prompt.trim() || references.length > 0)

  const settings: VideoEditSettings | null = ready
    ? {
        kind: "video-edit",
        mode,
        prompt,
        clip: clip.key,
        clipDuration: clip.duration!,
        references: references.map((reference) => reference.key),
        resolution,
      }
    : null

  return (
    <Rail>
      <RailTabs />

      <ToggleGroup
        value={[mode]}
        onValueChange={([next]) => next && setMode(next as EditMode)}
        spacing={2}
        aria-label="Mode"
        className="w-full shrink-0"
      >
        {EDIT_MODES.map((candidate) => (
          <ToggleGroupItem
            key={candidate.id}
            value={candidate.id}
            className="relative h-28 flex-1 items-end justify-start overflow-clip rounded-[12px] border-2 border-transparent p-2.5 font-heading text-sm font-bold uppercase aria-pressed:border-primary aria-pressed:text-primary"
          >
            <Image
              src={candidate.image}
              alt=""
              fill
              sizes="160px"
              className="object-cover"
            />
            <span className="absolute inset-x-0 bottom-0 h-2/3 bg-linear-to-b from-transparent to-background/90" />
            <span className="relative">{candidate.name}</span>
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <p className="shrink-0 text-xs/4.25 text-muted-foreground">
        {activeMode.description}
      </p>

      <Step
        number={1}
        title="Reference video"
        hint={`${EDIT_CLIP_SECONDS.min}–${EDIT_CLIP_SECONDS.max} seconds`}
      >
        <UploadSlot
          kind="video"
          label="Upload a clip"
          value={clip}
          onChange={setClip}
          check={checkClip}
          className="h-32"
        />
      </Step>

      <Step
        number={2}
        title="Characters and objects"
        hint={`${references.length} of ${EDIT_MAX_REFERENCES}`}
      >
        <div className="flex gap-2">
          {references.map((reference, index) => (
            <UploadSlot
              key={reference.key}
              kind="image"
              label="Image"
              value={reference}
              onChange={() =>
                setReferences(references.filter((_, at) => at !== index))
              }
              className="size-16 shrink-0"
            />
          ))}
          {references.length < EDIT_MAX_REFERENCES && (
            <UploadSlot
              // A fresh slot after each upload.
              key={references.length}
              kind="image"
              label=""
              value={null}
              onChange={(upload) =>
                upload && setReferences([...references, upload])
              }
              className={cn("size-16 shrink-0 gap-0")}
            />
          )}
        </div>
      </Step>

      <InputGroup className="min-h-24 shrink-0 rounded-xl">
        <InputGroupAddon
          align="block-start"
          className="justify-between px-3 pt-3 text-xs/4"
        >
          <Label htmlFor="edit-prompt" className="text-xs/4 text-muted-foreground">
            3 · Prompt
          </Label>
          <span className="text-faint">
            {references.length > 0 ? "Optional" : "Or add an image above"}
          </span>
        </InputGroupAddon>
        <InputGroupTextarea
          id="edit-prompt"
          value={prompt}
          onChange={(event) => setPrompt(event.target.value)}
          placeholder={
            mode === "motion"
              ? "Describe the new cast, scene or look"
              : "Say what to replace, and with what"
          }
          className="px-3 py-1.5 text-sm/5.25 placeholder:text-faint md:text-sm/5.25"
        />
      </InputGroup>

      <ToggleGroup
        value={[resolution]}
        onValueChange={([next]) => next && setResolution(next as Resolution)}
        variant="outline"
        spacing={2}
        aria-label="Quality"
        className="w-full shrink-0"
      >
        {resolutions.map((value) => (
          <ToggleGroupItem
            key={value}
            value={value}
            className="h-10 flex-1 rounded-[12px] text-[13px] font-semibold text-muted-foreground aria-pressed:bg-secondary aria-pressed:text-foreground"
          >
            {value}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>

      <GenerateButton settings={settings} />
    </Rail>
  )
}

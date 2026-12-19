"use client"

import { useState } from "react"
import Image from "next/image"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { PencilIcon, SparklesIcon, Volume1Icon, VolumeXIcon } from "lucide-react"

import { Rail } from "@/components/studio/studio-layout"
import { GenerateButton } from "@/components/studio/generate-button"
import { OptionSelect } from "@/components/studio/option-select"
import { ResolutionSelect } from "@/components/studio/resolution-select"
import { UploadSlot } from "@/components/studio/upload-slot"
import { buttonVariants } from "@/components/ui/button"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupTextarea,
} from "@/components/ui/input-group"
import { Label } from "@/components/ui/label"
import { Toggle } from "@/components/ui/toggle"
import { RailTabs } from "@/components/video/rail-tabs"
import {
  VIDEO_MODELS,
  toCredits,
  type AspectRatio,
  type Resolution,
} from "@/lib/catalog"
import type { VideoSettings } from "@/lib/generation"
import { DEFAULT_LOOK, GENRES, STYLES } from "@/lib/local/presets"
import { videoPrompt } from "@/lib/local/prompts"
import type { Upload } from "@/lib/upload"
import { useSelectedPreset } from "@/lib/video-draft"
import { cn } from "@/lib/utils"

const promptToggleClass =
  "rounded-md bg-secondary text-xs font-semibold text-foreground aria-pressed:bg-secondary"

/** Keeps a setting when the new model offers it, else takes the model's first. */
function keep<T>(options: readonly T[], current: T) {
  return options.includes(current) ? current : options[0]
}

/** The generation controls shared by every Create Video screen. */
export function ControlRail() {
  const router = useRouter()
  const preset = useSelectedPreset()
  const [prompt, setPrompt] = useState("")
  // No local LLM to rewrite prompts yet, so this starts off.
  const [enhance, setEnhance] = useState(false)
  const [audio, setAudio] = useState(true)
  const [modelId, setModelId] = useState(VIDEO_MODELS[0].id)
  const [duration, setDuration] = useState(5)
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>("16:9")
  const [resolution, setResolution] = useState<Resolution>("480p")
  const [startFrame, setStartFrame] = useState<Upload | null>(null)
  const [endFrame, setEndFrame] = useState<Upload | null>(null)
  const [genre, setGenre] = useState(DEFAULT_LOOK)
  const [style, setStyle] = useState(DEFAULT_LOOK)

  const model = VIDEO_MODELS.find((candidate) => candidate.id === modelId)!
  const takesEndFrame = model.frames === "start-and-end"

  function changeModel(id: string) {
    const next = VIDEO_MODELS.find((candidate) => candidate.id === id)!
    setModelId(id)
    setDuration(keep(next.durations, duration))
    setAspectRatio(keep(next.aspectRatios, aspectRatio))
    setResolution(keep(next.resolutions, resolution))
    if (next.frames !== "start-and-end") setEndFrame(null)
  }

  const settings: VideoSettings = {
    kind: "video",
    prompt,
    model: model.id,
    preset: preset.slug,
    genre,
    style,
    duration,
    aspectRatio,
    resolution,
    audio,
    enhance,
    startFrame: startFrame?.key,
    // An end frame only counts once there is a start frame to pair it with.
    endFrame: startFrame ? endFrame?.key : undefined,
  }

  return (
    <Rail>
      <RailTabs />

      <div className="relative flex h-29.5 shrink-0 flex-col justify-end overflow-clip rounded-xl px-3.5 py-3">
        <Image
          src={preset.image}
          alt=""
          fill
          sizes="320px"
          className="object-cover"
        />
        <div className="absolute inset-0 bg-linear-to-r from-background/85 via-background/20 to-transparent" />
        <p className="relative font-heading text-lg/5.5 font-bold tracking-[-0.01em] text-primary uppercase">
          {preset.name}
        </p>
        <p className="relative text-xs/4.5 text-soft">Camera preset</p>
        <Link
          href="/video/presets"
          className={cn(
            buttonVariants({ variant: "outline", size: "sm" }),
            "absolute top-2.5 right-2.5 h-6.5 gap-1.5 rounded-md border-input bg-background/70 text-xs font-semibold"
          )}
        >
          <PencilIcon data-icon="inline-start" />
          Change
        </Link>
      </div>

      <div className="flex shrink-0 gap-2 rounded-xl border bg-card p-2">
        <UploadSlot
          kind="image"
          label="Start frame"
          optional
          value={startFrame}
          onChange={setStartFrame}
          className="h-26 flex-1"
        />
        <UploadSlot
          kind="image"
          label={takesEndFrame ? "End frame" : "Not on this model"}
          optional={takesEndFrame}
          // The last frame needs a first one, and a model that takes both.
          disabled={!takesEndFrame || !startFrame}
          value={endFrame}
          onChange={setEndFrame}
          className="h-26 flex-1"
        />
      </div>

      <InputGroup className="min-h-42 shrink-0 rounded-xl">
        <InputGroupAddon align="block-start" className="px-3 pt-3">
          <Label htmlFor="prompt" className="text-xs/4 text-muted-foreground">
            Prompt
          </Label>
        </InputGroupAddon>
        <InputGroupTextarea
          id="prompt"
          value={prompt}
          onChange={(event) => setPrompt(event.target.value)}
          placeholder="Describe your video, like “A woman walking through a neon-lit city”"
          className="px-3 py-1.5 text-sm/5.25 placeholder:text-faint md:text-sm/5.25"
        />
        <InputGroupAddon align="block-end" className="gap-1.5 px-3 pb-3">
          <Toggle
            size="sm"
            pressed={enhance}
            onPressedChange={setEnhance}
            aria-label="Enhance the prompt"
            className={cn(promptToggleClass, !enhance && "text-muted-foreground")}
          >
            <SparklesIcon className={cn(enhance && "fill-primary text-primary")} />
            {enhance ? "Enhance on" : "Enhance off"}
          </Toggle>
          <Toggle
            size="sm"
            pressed={audio}
            onPressedChange={setAudio}
            aria-label="Generate audio"
            className={cn(promptToggleClass, !audio && "text-muted-foreground")}
          >
            {audio ? <Volume1Icon /> : <VolumeXIcon />}
            {audio ? "Audio on" : "Audio off"}
          </Toggle>
        </InputGroupAddon>
      </InputGroup>

      <div className="grid shrink-0 grid-cols-2 gap-2">
        <OptionSelect
          stacked
          label="Genre"
          value={genre}
          onValueChange={setGenre}
          options={GENRES.map((option) => ({
            value: option.id,
            label: option.name,
            description: option.description,
          }))}
        />
        <OptionSelect
          stacked
          label="Style"
          value={style}
          onValueChange={setStyle}
          options={STYLES.map((option) => ({
            value: option.id,
            label: option.name,
            description: option.description,
          }))}
        />
      </div>

      {/* What H3 will read: the prompt plus the camera, style and genre presets. */}
      <details className="shrink-0 rounded-xl border bg-card px-3.5 py-2.5 text-xs/4.5" open>
        <summary className="cursor-pointer font-semibold text-muted-foreground select-none">
          Final prompt
        </summary>
        <p
          data-testid="final-prompt"
          className="mt-2 max-h-40 overflow-y-auto whitespace-pre-wrap text-soft"
        >
          {prompt.trim() ? videoPrompt(settings) : "Write a prompt to see what H3 will read."}
        </p>
      </details>

      <OptionSelect
        stacked
        label="Model"
        value={model.id}
        onValueChange={changeModel}
        options={VIDEO_MODELS.map((candidate) => ({
          value: candidate.id,
          label: candidate.name,
          description: candidate.description,
          price: {
            prefix: "from",
            credits: toCredits(
              candidate.durations[0] *
                candidate.gpuSecondsPerSecond(candidate.resolutions[0], false)
            ),
          },
        }))}
      />

      <div className="grid shrink-0 grid-cols-3 gap-2">
        <OptionSelect
          label="Duration"
          value={duration}
          onValueChange={setDuration}
          options={model.durations.map((value) => ({ value, label: `${value}s` }))}
        />
        <OptionSelect
          label="Aspect ratio"
          value={aspectRatio}
          onValueChange={setAspectRatio}
          options={model.aspectRatios.map((value) => ({ value, label: value }))}
        />
        <ResolutionSelect
          value={resolution}
          onValueChange={setResolution}
          resolutions={model.resolutions}
        />
      </div>

      <GenerateButton
        settings={prompt.trim() ? settings : null}
        estimate={toCredits(duration * model.gpuSecondsPerSecond(resolution, audio))}
        onStarted={() => router.push("/video/history")}
      />
    </Rail>
  )
}

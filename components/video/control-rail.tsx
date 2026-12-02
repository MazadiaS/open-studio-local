"use client"

import { useEffect, useEffectEvent, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useAuth, useClerk } from "@clerk/nextjs"
import {
  AtSignIcon,
  ChevronRightIcon,
  ClockIcon,
  GemIcon,
  ImageIcon,
  PencilIcon,
  RectangleHorizontalIcon,
  SparkleIcon,
  SparklesIcon,
  Volume1Icon,
  VolumeXIcon,
} from "lucide-react"

import { Button, buttonVariants } from "@/components/ui/button"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from "@/components/ui/input-group"
import { Label } from "@/components/ui/label"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Toggle } from "@/components/ui/toggle"
import {
  savePendingGeneration,
  takePendingGeneration,
} from "@/lib/pending-generation"
import { selectedPreset } from "@/lib/presets"
import { startVideoJob } from "@/lib/video-jobs"
import {
  ASPECT_RATIOS,
  DURATIONS,
  RESOLUTIONS,
  VIDEO_MODEL_NAME,
  estimateCost,
  type AspectRatio,
  type Duration,
  type Resolution,
  type VideoSettings,
} from "@/lib/video-model"
import { cn } from "@/lib/utils"

const tabClass =
  "h-9 flex-none px-0 text-muted-foreground data-active:font-semibold group-data-horizontal/tabs:after:-bottom-px group-data-horizontal/tabs:after:bg-primary"

const settingClass =
  "h-10 justify-start gap-1.75 rounded-[12px] px-3 text-[13px] font-semibold"

const resolutions = Object.keys(RESOLUTIONS) as Resolution[]

/** The option after `current`, wrapping around at the end. */
function next<T>(options: readonly T[], current: T) {
  return options[(options.indexOf(current) + 1) % options.length]
}

const promptToggleClass =
  "rounded-md bg-secondary text-xs font-semibold text-foreground aria-pressed:bg-secondary"

function FrameSlot({ label }: { label: string }) {
  return (
    <button
      type="button"
      className="relative flex h-26 flex-1 flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-input bg-muted text-xs font-medium text-subtle outline-none transition-colors hover:bg-secondary focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <span className="absolute top-1.5 right-2 text-[10px]/3 text-faint">
        Optional
      </span>
      <span className="flex size-8 items-center justify-center rounded-[9px] bg-raised text-soft">
        <ImageIcon aria-hidden="true" className="size-4" />
      </span>
      {label}
    </button>
  )
}

/** The generation controls shared by every screen under /video. */
export function ControlRail() {
  const router = useRouter()
  const clerk = useClerk()
  const { isLoaded, isSignedIn } = useAuth()
  const [prompt, setPrompt] = useState("")
  const [audio, setAudio] = useState(true)
  const [duration, setDuration] = useState<Duration>(5)
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>("16:9")
  const [resolution, setResolution] = useState<Resolution>("720p")
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function start(settings: VideoSettings) {
    setStarting(true)
    setError(null)
    try {
      await startVideoJob(settings)
      router.push("/video/history")
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not start the generation."
      )
    } finally {
      setStarting(false)
    }
  }

  function generate() {
    const settings = { prompt, duration, aspectRatio, resolution, audio }

    // Signed-out visitors sign in first; the generation starts when they return.
    if (!isSignedIn) {
      savePendingGeneration(settings)
      const returnTo = window.location.href
      clerk.openSignIn({
        fallbackRedirectUrl: returnTo,
        signUpFallbackRedirectUrl: returnTo,
      })
      return
    }

    void start(settings)
  }

  const resumePendingGeneration = useEffectEvent(async () => {
    const pending = await takePendingGeneration()
    if (!pending) return

    setPrompt(pending.prompt)
    setAudio(pending.audio)
    setDuration(pending.duration)
    setAspectRatio(pending.aspectRatio)
    setResolution(pending.resolution)
    void start(pending)
  })

  // Fires when sign-in completes, in the dialog or after a redirect back here.
  useEffect(
    () =>
      clerk.addListener(({ session }) => {
        if (session) void resumePendingGeneration()
      }),
    [clerk]
  )

  return (
    <aside className="flex w-80 shrink-0 flex-col gap-2.5 overflow-y-auto pb-1">
      <Tabs defaultValue="create" className="shrink-0">
        <TabsList
          variant="line"
          className="w-full justify-start gap-5 border-b p-0 group-data-horizontal/tabs:h-9"
        >
          <TabsTrigger value="create" className={tabClass}>
            Create Video
          </TabsTrigger>
          <TabsTrigger value="edit" className={tabClass}>
            Edit Video
          </TabsTrigger>
        </TabsList>
      </Tabs>

      <div
        className="relative flex h-29.5 shrink-0 flex-col justify-end rounded-xl border border-white/8 bg-origin-border px-3.5 py-3"
        style={{
          backgroundImage: `linear-gradient(in oklab 90deg, #0B0C0ED9 0%, #0B0C0E33 60%, #0B0C0E00 100%), ${selectedPreset.gradient}`,
        }}
      >
        <p className="font-heading text-lg/5.5 font-bold tracking-[-0.01em] text-primary uppercase">
          {selectedPreset.name}
        </p>
        <p className="text-xs/4.5 text-soft">{VIDEO_MODEL_NAME}</p>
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
        <FrameSlot label="Start frame" />
        <FrameSlot label="End frame" />
      </div>

      <InputGroup className="min-h-44 shrink-0 rounded-xl">
        <InputGroupAddon align="block-start" className="px-3 pt-3">
          <Label htmlFor="prompt" className="text-xs/4 text-muted-foreground">
            Prompt
          </Label>
        </InputGroupAddon>
        <InputGroupTextarea
          id="prompt"
          value={prompt}
          onChange={(event) => setPrompt(event.target.value)}
          placeholder="Describe your video, like “A woman walking through a neon-lit city”. Add elements using @"
          className="px-3 py-1.5 text-sm/5.25 placeholder:text-faint md:text-sm/5.25"
        />
        <InputGroupAddon align="block-end" className="gap-1.5 px-3 pb-3">
          <Toggle size="sm" defaultPressed className={promptToggleClass}>
            <SparklesIcon className="fill-primary text-primary" />
            Enhance on
          </Toggle>
          <Toggle
            size="sm"
            pressed={audio}
            onPressedChange={setAudio}
            aria-label="Generate audio"
            className={cn(promptToggleClass, !audio && "text-muted-foreground")}
          >
            {audio ? <Volume1Icon /> : <VolumeXIcon />}
            {audio ? "On" : "Off"}
          </Toggle>
          <InputGroupButton
            variant="secondary"
            size="sm"
            className="rounded-md text-xs font-semibold"
          >
            <AtSignIcon data-icon="inline-start" />
            Elements
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>

      <Button
        variant="outline"
        className="h-14 shrink-0 justify-between rounded-xl px-3.5"
      >
        <span className="flex flex-col items-start gap-0.5">
          <span className="text-[11px]/3.5 text-muted-foreground">Model</span>
          <span className="text-sm/4.5 font-semibold">{VIDEO_MODEL_NAME}</span>
        </span>
        <ChevronRightIcon data-icon="inline-end" className="text-muted-foreground" />
      </Button>

      <div className="grid shrink-0 grid-cols-3 gap-2">
        <Button
          variant="outline"
          aria-label={`Duration: ${duration} seconds. Click to change.`}
          onClick={() => setDuration(next(DURATIONS, duration))}
          className={settingClass}
        >
          <ClockIcon data-icon="inline-start" />
          {duration}s
        </Button>
        <Button
          variant="outline"
          aria-label={`Aspect ratio: ${aspectRatio}. Click to change.`}
          onClick={() => setAspectRatio(next(ASPECT_RATIOS, aspectRatio))}
          className={settingClass}
        >
          <RectangleHorizontalIcon data-icon="inline-start" />
          {aspectRatio}
        </Button>
        <Button
          variant="outline"
          aria-label={`Resolution: ${resolution}. Click to change.`}
          onClick={() => setResolution(next(resolutions, resolution))}
          className={settingClass}
        >
          <GemIcon data-icon="inline-start" />
          {resolution}
        </Button>
      </div>

      {error && (
        <p role="alert" className="shrink-0 text-xs/4.5 text-destructive">
          {error}
        </p>
      )}

      <Button
        onClick={generate}
        // Until Clerk loads there is no telling whether to sign in or generate.
        disabled={!isLoaded || starting || !prompt.trim()}
        className="mb-0.75 h-12 shrink-0 gap-2.5 rounded-[12px] text-[15px] font-semibold shadow-[0_3px_0_var(--color-primary-shadow)]"
      >
        {starting ? "Starting…" : "Generate"}
        <span className="flex items-center gap-1">
          <SparkleIcon data-icon="inline-end" className="fill-current" />
          ~${estimateCost({ duration, resolution }).toFixed(2)}
        </span>
      </Button>
    </aside>
  )
}

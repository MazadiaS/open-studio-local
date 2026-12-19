"use client"

import { useId, useState } from "react"
import Image from "next/image"
import { useAuth, useClerk } from "@/lib/local-auth"
import {
  CheckIcon,
  PlusIcon,
  SunIcon,
  VideoIcon,
  Volume1Icon,
  VolumeXIcon,
  XIcon,
  type LucideIcon,
} from "lucide-react"

import { GenerateButton } from "@/components/studio/generate-button"
import { OptionSelect } from "@/components/studio/option-select"
import { ResolutionSelect } from "@/components/studio/resolution-select"
import {
  Composer,
  ComposerPrompt,
  pillClass,
  pillSelectClass,
} from "@/components/studios/composer"
import { StudioGenerations } from "@/components/studios/studio-generations"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Spinner } from "@/components/ui/spinner"
import { Toggle } from "@/components/ui/toggle"
import {
  CINEMA_MODEL,
  UNTIMED_RESOLUTIONS,
  type AspectRatio,
  type Resolution,
} from "@/lib/catalog"
import { creditCost, type CinemaSettings } from "@/lib/generation"
import { pickedGenre } from "@/lib/studio-draft"
import {
  CINEMA_APERTURES,
  CINEMA_CAMERAS,
  CINEMA_FOCALS,
  CINEMA_GENRES,
  CINEMA_LENSES,
  CINEMA_LIGHTING,
  CINEMA_MOVEMENTS,
  findChoice,
  genreImage,
  type Choice,
} from "@/lib/studios"
import { uploadFile, type Upload } from "@/lib/upload"
import { cn } from "@/lib/utils"

const chipClass =
  "flex h-8 min-w-0 items-center gap-1.75 rounded-full bg-secondary pr-3 pl-2.5 text-xs outline-none transition-colors hover:bg-raised focus-visible:ring-3 focus-visible:ring-ring/50"

const dialogClass =
  "flex flex-col gap-0 rounded-[18px] bg-card p-0 ring-white/10"

function DialogBar({ title, description }: { title: string; description: string }) {
  return (
    <div className="flex h-13 shrink-0 items-center px-4">
      <DialogTitle className="font-sans text-sm font-semibold">{title}</DialogTitle>
      <DialogDescription className="sr-only">{description}</DialogDescription>
    </div>
  )
}

/** The genre chip, and the dialog it opens: a preview beside the list. */
function GenrePicker({
  value,
  onValueChange,
}: {
  value: string
  onValueChange: (value: string) => void
}) {
  const [previewing, setPreviewing] = useState<string | null>(null)
  const selected = findChoice(CINEMA_GENRES, value)!
  const preview = findChoice(CINEMA_GENRES, previewing) ?? selected

  return (
    <Dialog onOpenChange={() => setPreviewing(null)}>
      <DialogTrigger className={cn(chipClass, "pl-1.25")}>
        <Image
          src={genreImage(selected.id)}
          alt=""
          width={22}
          height={22}
          className="size-5.5 shrink-0 rounded-full object-cover"
        />
        <span className="text-muted-foreground">Genre:</span>
        <span className="font-semibold">{selected.name}</span>
      </DialogTrigger>
      <DialogContent className={cn(dialogClass, "sm:max-w-140")}>
        <DialogBar title="Genre" description="Sets the pacing and mood of the shot." />
        <div className="flex gap-2 px-2 pb-2 max-sm:flex-col">
          <div className="flex min-h-48 flex-1 flex-col items-center justify-center gap-4 rounded-xl bg-panel p-4">
            <Image
              src={genreImage(preview.id)}
              alt=""
              width={200}
              height={200}
              className="size-32 rounded-full object-cover sm:size-50"
            />
            <p className="max-w-60 text-center text-xs/4.25 text-muted-foreground">
              {preview.direction.replace(/^[^:]+:\s*/, "") ||
                "No genre: the scene sets its own pacing and mood."}
            </p>
          </div>
          <ul className="flex shrink-0 flex-col gap-0.5 sm:w-50">
            {CINEMA_GENRES.map((genre) => (
              <li key={genre.id}>
                <button
                  type="button"
                  aria-pressed={genre.id === value}
                  onClick={() => onValueChange(genre.id)}
                  onPointerEnter={() => setPreviewing(genre.id)}
                  onFocus={() => setPreviewing(genre.id)}
                  className="flex h-12 w-full items-center gap-2.5 rounded-[10px] px-2.5 text-left text-sm text-subtle outline-none transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 aria-pressed:bg-secondary aria-pressed:font-semibold aria-pressed:text-foreground"
                >
                  <Image
                    src={genreImage(genre.id)}
                    alt=""
                    width={30}
                    height={30}
                    className="size-7.5 shrink-0 rounded-full object-cover"
                  />
                  <span className="flex-1">{genre.name}</span>
                  {genre.id === value && (
                    <CheckIcon aria-hidden="true" className="size-4 text-primary" strokeWidth={2.5} />
                  )}
                </button>
              </li>
            ))}
          </ul>
        </div>
      </DialogContent>
    </Dialog>
  )
}

type RigColumn = {
  label: string
  choices: readonly Choice[]
  value: string
  onValueChange: (value: string) => void
}

/** A chip that opens one column of options per part of the rig. */
function RigPicker({
  label,
  title,
  description,
  icon: Icon,
  columns,
}: {
  label: string
  title: string
  description: string
  icon: LucideIcon
  columns: RigColumn[]
}) {
  // The chip names what was picked; parts left on Auto go unmentioned.
  const picked = columns.flatMap((column) => {
    const choice = findChoice(column.choices, column.value)
    return choice && choice.id !== "auto" ? [choice.name] : []
  })

  return (
    <Dialog>
      <DialogTrigger className={chipClass}>
        <Icon aria-hidden="true" className="size-3.5 shrink-0 text-soft" />
        <span className="text-muted-foreground">{label}:</span>
        <span className="truncate font-semibold">{picked.join(", ") || "Auto"}</span>
      </DialogTrigger>
      <DialogContent
        className={cn(dialogClass, columns.length > 2 ? "sm:max-w-180" : "sm:max-w-100")}
      >
        <DialogBar title={title} description={description} />
        <div
          className={cn(
            "grid max-h-[70dvh] gap-2 overflow-y-auto px-2 pb-2",
            columns.length > 2 ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-2"
          )}
        >
          {columns.map((column) => (
            <fieldset
              key={column.label}
              className="flex flex-col gap-1.5 rounded-xl bg-panel px-2 pt-3 pb-2"
            >
              <legend className="float-left pb-1 text-center text-[10px]/3.5 font-semibold tracking-[0.08em] text-muted-foreground uppercase">
                {column.label}
              </legend>
              {column.choices.map((choice) => (
                <button
                  key={choice.id}
                  type="button"
                  aria-pressed={choice.id === column.value}
                  onClick={() => column.onValueChange(choice.id)}
                  className="flex h-11 items-center justify-center rounded-full border-[1.5px] border-transparent bg-muted px-2 text-center text-[13px]/4 font-medium text-soft outline-none transition-colors hover:bg-secondary focus-visible:ring-3 focus-visible:ring-ring/50 aria-pressed:border-primary aria-pressed:font-semibold aria-pressed:text-primary"
                >
                  {choice.name}
                </button>
              ))}
            </fieldset>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  )
}

/** The optional first frame, as a pill in the composer. */
function StartFrame({
  value,
  onChange,
  onUploadingChange,
}: {
  value: Upload | null
  onChange: (upload: Upload | null) => void
  onUploadingChange: (uploading: boolean) => void
}) {
  const id = useId()
  const clerk = useClerk()
  const { isSignedIn } = useAuth()
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function pick(file: File | undefined) {
    if (!file) return
    setUploading(true)
    onUploadingChange(true)
    setError(null)
    try {
      onChange(await uploadFile(file))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The upload failed.")
    } finally {
      setUploading(false)
      onUploadingChange(false)
    }
  }

  if (value) {
    return (
      <span className={cn(pillClass, "px-1.25")}>
        {/* A local preview of the member's own file; nothing to optimize. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={value.previewUrl} alt="" className="size-5.5 rounded-sm object-cover" />
        Start frame
        <button
          type="button"
          aria-label="Remove start frame"
          onClick={() => onChange(null)}
          className="flex size-5.5 items-center justify-center rounded-sm text-soft outline-none hover:bg-raised focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <XIcon aria-hidden="true" className="size-3" />
        </button>
      </span>
    )
  }

  return (
    <label
      htmlFor={id}
      // Uploads belong to an organization, so visitors sign in first.
      onClick={(event) => {
        if (!isSignedIn) {
          event.preventDefault()
          clerk.openSignIn()
        }
      }}
      className={cn(
        pillClass,
        "cursor-pointer transition-colors hover:bg-raised has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
        error && "text-destructive"
      )}
    >
      <input
        id={id}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        disabled={uploading}
        className="sr-only"
        onChange={(event) => {
          void pick(event.target.files?.[0])
          event.target.value = ""
        }}
      />
      {uploading ? <Spinner /> : <PlusIcon aria-hidden="true" className="size-3.5" />}
      {error ?? "Start frame"}
    </label>
  )
}

/**
 * Cinema Studio: set the genre, style and camera from the chips, describe
 * the scene in the composer, and generate. Shots collect in a grid below.
 */
export function CinemaStudio() {
  // Explore can open the studio with a genre already picked.
  const [genre, setGenre] = useState(() => pickedGenre() ?? CINEMA_GENRES[0].id)
  const [prompt, setPrompt] = useState("")
  const [audio, setAudio] = useState(true)
  const [startFrame, setStartFrame] = useState<Upload | null>(null)
  const [uploadingFrame, setUploadingFrame] = useState(false)
  const [camera, setCamera] = useState(CINEMA_CAMERAS[0].id)
  const [lens, setLens] = useState(CINEMA_LENSES[0].id)
  const [focal, setFocal] = useState(CINEMA_FOCALS[0].id)
  const [aperture, setAperture] = useState(CINEMA_APERTURES[0].id)
  const [movement, setMovement] = useState(CINEMA_MOVEMENTS[0].id)
  const [lighting, setLighting] = useState(CINEMA_LIGHTING[0].id)
  const [duration, setDuration] = useState(CINEMA_MODEL.durations[0])
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>("16:9")
  const [resolution, setResolution] = useState<Resolution>("480p")

  const settings: CinemaSettings = {
    kind: "cinema",
    prompt,
    genre,
    camera,
    lens,
    focal,
    aperture,
    movement,
    lighting,
    duration,
    aspectRatio,
    resolution,
    audio,
    startFrame: startFrame?.key,
  }

  // The chosen genre sits in the middle of the fan, between its neighbours.
  const at = CINEMA_GENRES.findIndex((candidate) => candidate.id === genre)
  const beside = (offset: number) =>
    CINEMA_GENRES[(at + offset + CINEMA_GENRES.length) % CINEMA_GENRES.length].id

  return (
    <>
      <div className="flex flex-col items-center gap-6 lg:gap-7">
        <div aria-hidden="true" className="flex max-w-full items-center justify-center overflow-clip py-3">
          <Image
            src={genreImage(beside(-1))}
            alt=""
            width={250}
            height={156}
            className="h-24 w-38 shrink-0 -rotate-7 rounded-xl object-cover opacity-75 sm:h-39 sm:w-62.5 sm:rounded-[16px]"
          />
          <Image
            src={genreImage(genre)}
            alt=""
            width={310}
            height={194}
            priority
            className="relative h-30 w-48 shrink-0 rounded-[14px] border-2 border-white/20 object-cover sm:h-48.5 sm:w-77.5 sm:rounded-[18px]"
          />
          <Image
            src={genreImage(beside(1))}
            alt=""
            width={250}
            height={156}
            className="h-24 w-38 shrink-0 rotate-7 rounded-xl object-cover opacity-75 sm:h-39 sm:w-62.5 sm:rounded-[16px]"
          />
        </div>
        <h1 className="text-center font-heading text-[30px]/8.5 font-bold tracking-[-0.02em] uppercase sm:text-[44px]/12 xl:text-[56px]/14.5">
          Set the camera.
          <br />
          <span className="text-primary">Shoot the impossible.</span>
        </h1>
      </div>

      <div className="flex flex-col items-center gap-2.5">
        <div className="flex max-w-full flex-wrap justify-center gap-1 rounded-[20px] border bg-card p-1">
          <GenrePicker value={genre} onValueChange={setGenre} />
          <RigPicker
            label="Style"
            title="Style settings"
            description="How the camera moves and how the scene is lit."
            icon={SunIcon}
            columns={[
              { label: "Movement", choices: CINEMA_MOVEMENTS, value: movement, onValueChange: setMovement },
              { label: "Lighting", choices: CINEMA_LIGHTING, value: lighting, onValueChange: setLighting },
            ]}
          />
          <RigPicker
            label="Camera"
            title="Camera settings"
            description="The camera, lens, focal length and aperture the shot is made on."
            icon={VideoIcon}
            columns={[
              { label: "Camera", choices: CINEMA_CAMERAS, value: camera, onValueChange: setCamera },
              { label: "Lens", choices: CINEMA_LENSES, value: lens, onValueChange: setLens },
              { label: "Focal length", choices: CINEMA_FOCALS, value: focal, onValueChange: setFocal },
              { label: "Aperture", choices: CINEMA_APERTURES, value: aperture, onValueChange: setAperture },
            ]}
          />
        </div>

        <Composer>
          <div className="flex min-w-0 flex-1 flex-col gap-3.5">
            <ComposerPrompt
              value={prompt}
              // The server refuses a longer scene.
              maxLength={4000}
              onChange={(event) => setPrompt(event.target.value)}
              placeholder="Describe your scene, like “A detective studies a photograph under a desk lamp”"
              aria-label="Scene"
            />
            <div className="flex flex-wrap items-center gap-1.5">
              <StartFrame
                value={startFrame}
                onChange={setStartFrame}
                onUploadingChange={setUploadingFrame}
              />
              <OptionSelect
                label="Aspect ratio"
                value={aspectRatio}
                onValueChange={setAspectRatio}
                options={CINEMA_MODEL.aspectRatios.map((value) => ({ value, label: value }))}
                className={pillSelectClass}
              />
              <ResolutionSelect
                value={resolution}
                onValueChange={setResolution}
                resolutions={CINEMA_MODEL.resolutions}
                className={pillSelectClass}
              />
              <OptionSelect
                label="Duration"
                value={duration}
                onValueChange={setDuration}
                options={CINEMA_MODEL.durations.map((value) => ({
                  value,
                  label: `${value}s`,
                }))}
                className={pillSelectClass}
              />
              <Toggle
                size="sm"
                pressed={audio}
                onPressedChange={setAudio}
                aria-label="Generate audio"
                className={cn(
                  "h-8 rounded-[9px] bg-secondary px-2.5 text-xs font-semibold text-foreground aria-pressed:bg-secondary",
                  !audio && "text-muted-foreground"
                )}
              >
                {audio ? <Volume1Icon /> : <VolumeXIcon />}
                {audio ? "On" : "Off"}
              </Toggle>
            </div>
          </div>
          <GenerateButton
            tall
            // A frame still uploading is not in the settings yet: wait for it,
            // or the shot would be generated, and charged, without it.
            settings={prompt.trim() && !uploadingFrame ? settings : null}
            estimate={creditCost(settings)}
            untimed={UNTIMED_RESOLUTIONS.includes(resolution)}
            onStarted={() => setPrompt("")}
          />
        </Composer>
      </div>

      <StudioGenerations
        kind="cinema"
        title="My generations"
        unit="shot"
        empty="Shots your organization directs show up here."
      />
    </>
  )
}

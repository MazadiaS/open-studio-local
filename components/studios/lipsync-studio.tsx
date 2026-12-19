"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { CheckIcon, SparkleIcon } from "lucide-react"

import { GenerateButton } from "@/components/studio/generate-button"
import { OptionSelect } from "@/components/studio/option-select"
import { ResolutionSelect } from "@/components/studio/resolution-select"
import { UploadSlot } from "@/components/studio/upload-slot"
import { Composer, ComposerPrompt, pillSelectClass } from "@/components/studios/composer"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import {
  LIPSYNC_MODELS,
  getLipsyncModel,
  lipsyncDurations,
  toCredits,
  type AspectRatio,
  type Resolution,
  UNTIMED_RESOLUTIONS,
} from "@/lib/catalog"
import type { LipsyncSettings } from "@/lib/generation"
import {
  LIPSYNC_DELIVERIES,
  LIPSYNC_VOICES,
  findChoice,
  lipsyncMaxChars,
  type LipsyncVoice,
} from "@/lib/studios"
import type { Upload } from "@/lib/upload"
import { cn } from "@/lib/utils"

/** Keeps a setting when the new model offers it, else takes the model's first. */
function keep<T>(options: readonly T[], current: T) {
  return options.includes(current) ? current : options[0]
}

function gradient(voice: LipsyncVoice) {
  return {
    backgroundImage: `linear-gradient(160deg, ${voice.colors[0]}, ${voice.colors[1]})`,
  }
}

/**
 * Lipsync Studio: add the portrait and write the line in the composer, pick
 * the voice from the cards under it, and generate. The composer is laid out
 * like the Image one: a small reference slot beside the prompt, settings
 * under it, Generate at the side.
 */
export function LipsyncStudio() {
  const router = useRouter()
  const [portrait, setPortrait] = useState<Upload | null>(null)
  const [script, setScript] = useState("")
  const [voiceId, setVoiceId] = useState(LIPSYNC_VOICES[0].id)
  const [delivery, setDelivery] = useState(LIPSYNC_DELIVERIES[0].id)
  const [modelId, setModelId] = useState(LIPSYNC_MODELS[0].id)
  const [duration, setDuration] = useState(lipsyncDurations(LIPSYNC_MODELS[0])[0])
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>("9:16")
  const [resolution, setResolution] = useState<Resolution>("480p")

  const model = getLipsyncModel(modelId)!
  const voice = findChoice(LIPSYNC_VOICES, voiceId)!
  const maxChars = lipsyncMaxChars(duration)
  const line = script.trim()
  const tooLong = line.length > maxChars

  function changeModel(id: string) {
    const next = getLipsyncModel(id)!
    setModelId(id)
    setDuration(keep(lipsyncDurations(next), duration))
    setAspectRatio(keep(next.aspectRatios, aspectRatio))
    setResolution(keep(next.resolutions, resolution))
  }

  const settings: LipsyncSettings | null =
    portrait && line && !tooLong
      ? {
          kind: "lipsync",
          prompt: line,
          portrait: portrait.key,
          model: model.id,
          voice: voice.id,
          delivery,
          duration,
          aspectRatio,
          resolution,
        }
      : null

  return (
    <>
      <div className="flex flex-col items-center gap-4 pt-4 lg:pt-6">
        <p className="text-[13px]/4 font-semibold tracking-[0.08em] text-muted-foreground uppercase">
          Lipsync Studio
        </p>
        <h1 className="max-w-190 text-center font-heading text-[30px]/8.5 font-bold tracking-[-0.02em] uppercase sm:text-[44px]/12 xl:text-[56px]/14.5">
          Make any portrait <span className="text-primary">talk</span>
        </h1>
      </div>

      <Composer>
        <div className="flex min-w-0 flex-1 flex-col gap-3.5">
          <div className="flex items-start gap-3">
            <UploadSlot
              kind="image"
              label="Portrait"
              value={portrait}
              onChange={setPortrait}
              className="size-16 shrink-0 gap-1 p-0 text-[10px] [&>span:first-of-type]:size-6"
            />
            <ComposerPrompt
              value={script}
              onChange={(event) => setScript(event.target.value)}
              placeholder="Type what they should say"
              aria-label="Script"
            />
            <span
              className={cn(
                "shrink-0 py-1 text-[11px]/5.25 text-faint tabular-nums",
                tooLong && "text-destructive"
              )}
            >
              {line.length} / {maxChars}
            </span>
          </div>
          {tooLong && (
            <p role="alert" className="text-xs/4 text-destructive">
              Too long for a {duration}s clip. Shorten the line or add seconds.
            </p>
          )}
          <div className="flex flex-wrap items-center gap-1.5">
            <OptionSelect
              label="Model"
              value={model.id}
              onValueChange={changeModel}
              options={LIPSYNC_MODELS.map((candidate) => ({
                value: candidate.id,
                label: candidate.name,
                description: candidate.description,
                price: {
                  prefix: "from",
                  credits: toCredits(
                    lipsyncDurations(candidate)[0] *
                      candidate.gpuSecondsPerSecond(candidate.resolutions[0], true)
                  ),
                },
              }))}
              className={pillSelectClass}
            />
            <OptionSelect
              label="Delivery"
              value={delivery}
              onValueChange={setDelivery}
              options={LIPSYNC_DELIVERIES.map((choice) => ({
                value: choice.id,
                label: `${choice.name} delivery`,
              }))}
              className={pillSelectClass}
            />
            {/* A model that follows the portrait's shape has no ratio to pick. */}
            {!model.adaptiveRatio && (
              <OptionSelect
                label="Aspect ratio"
                value={aspectRatio}
                onValueChange={setAspectRatio}
                options={model.aspectRatios.map((value) => ({ value, label: value }))}
                className={pillSelectClass}
              />
            )}
            <ResolutionSelect
              value={resolution}
              onValueChange={setResolution}
              resolutions={model.resolutions}
              className={pillSelectClass}
            />
            <OptionSelect
              label="Duration"
              value={duration}
              onValueChange={setDuration}
              options={lipsyncDurations(model).map((value) => ({
                value,
                label: `${value}s`,
              }))}
              className={pillSelectClass}
            />
          </div>
        </div>

        <GenerateButton
          tall
          settings={settings}
          estimate={toCredits(duration * model.gpuSecondsPerSecond(resolution, true))}
          untimed={UNTIMED_RESOLUTIONS.includes(resolution)}
          onStarted={() => {
            setScript("")
            router.push("/studios/lipsync/generations")
          }}
        />
      </Composer>

      <section className="@container flex flex-col items-center gap-3.5">
        <h2 className="flex items-center gap-2 text-[15px]/5 font-semibold">
          <SparkleIcon aria-hidden="true" className="size-3.5 fill-primary text-primary" />
          Pick a voice
        </h2>
        <ToggleGroup
          value={[voice.id]}
          onValueChange={([next]) => next && setVoiceId(next as string)}
          spacing={3}
          aria-label="Voice"
          className="grid w-full grid-cols-2 items-stretch @lg:grid-cols-3 @4xl:grid-cols-5"
        >
          {LIPSYNC_VOICES.map((candidate) => (
            <ToggleGroupItem
              key={candidate.id}
              value={candidate.id}
              style={gradient(candidate)}
              className="group/voice relative h-auto min-h-29 min-w-0 flex-col items-start justify-end gap-0.5 rounded-[14px] border-2 border-transparent p-3 text-left whitespace-normal text-white hover:text-white aria-pressed:border-primary aria-pressed:text-white"
            >
              <span className="absolute top-2.5 right-2.5 hidden size-5.5 items-center justify-center rounded-full bg-primary text-primary-foreground group-aria-pressed/voice:flex">
                <CheckIcon aria-hidden="true" className="size-3" strokeWidth={3.5} />
              </span>
              <span className="font-heading text-[15px]/4.5 font-bold uppercase">
                {candidate.name}
              </span>
              <span className="text-xs/4 font-normal text-white/80">
                {candidate.tone}
              </span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </section>
    </>
  )
}

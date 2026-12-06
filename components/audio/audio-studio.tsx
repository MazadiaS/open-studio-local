"use client"

import { useState } from "react"
import { DownloadIcon, Trash2Icon, TriangleAlertIcon } from "lucide-react"

import { ClipPlayer } from "@/components/audio/clip-player"
import { Rail, StudioLayout } from "@/components/studio/studio-layout"
import { GenerateButton } from "@/components/studio/generate-button"
import { formatTimestamp } from "@/components/studio/job-meta"
import { OptionSelect } from "@/components/studio/option-select"
import { RunStatus } from "@/components/studio/run-status"
import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupTextarea,
} from "@/components/ui/input-group"
import { Label } from "@/components/ui/label"
import { Spinner } from "@/components/ui/spinner"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Panel, PanelHeader } from "@/components/video/panel"
import {
  SPEECH_MAX_CHARS,
  SPEECH_MODELS,
  VOICES,
  formatCredits,
  getSpeechModel,
  getVoice,
  toCredits,
} from "@/lib/catalog"
import type { AudioSettings, Job } from "@/lib/generation"
import { removeJob, useJobs } from "@/lib/jobs"
import { cn } from "@/lib/utils"

const clipClass = "flex min-h-33 shrink-0 items-center gap-4.5 rounded-xl border px-4.5 py-4"

function Clip({ job }: { job: Job }) {
  const settings = job.settings as AudioSettings
  const voice = getVoice(settings.voice)
  const output = job.outputs[0]

  const remove = (
    <Button
      variant="secondary"
      size="icon"
      aria-label="Remove"
      onClick={() => removeJob("audio", job.id)}
      className="rounded-md"
    >
      <Trash2Icon />
    </Button>
  )

  if (job.status === "error") {
    return (
      <li className={cn(clipClass, "bg-card")}>
        <TriangleAlertIcon aria-hidden="true" className="size-7 shrink-0 text-destructive" />
        <p className="flex-1 text-[13px]/4.75 text-muted-foreground">
          {job.error} Your credits were refunded.
        </p>
        {remove}
      </li>
    )
  }

  if (job.status === "pending" || !output) {
    return (
      <li className={cn(clipClass, "bg-card")}>
        <RunStatus job={job}>
          {({ step, lost }) => (
            <>
              <Spinner className="size-11 shrink-0 text-primary" />
              <div className="flex flex-col gap-1.5">
                <p className="font-heading text-[15px] font-bold uppercase">
                  {lost ? "Lost the connection" : (step ?? "Starting")}
                </p>
                <p className="text-[13px] text-muted-foreground">
                  {lost
                    ? "Reload to check on it again."
                    : "Usually ready in a few seconds."}
                </p>
              </div>
            </>
          )}
        </RunStatus>
      </li>
    )
  }

  return (
    <li className={cn(clipClass, "bg-background")}>
      <div className="flex min-w-0 flex-1 flex-col gap-2.5">
        <ClipPlayer src={output.url} label={`${voice?.name ?? "voiceover"} clip`} />
        <p className="line-clamp-2 text-[13px]/4.75 text-muted-foreground">
          {settings.prompt}
        </p>
      </div>
      <div className="flex w-37.5 shrink-0 flex-col gap-2">
        <p className="font-heading text-[15px] font-bold text-primary uppercase">
          {voice?.name}
        </p>
        <div className="flex flex-wrap gap-1.5">
          {[
            getSpeechModel(settings.model)?.name ?? settings.model,
            formatCredits(job.credits),
          ].map((spec) => (
            <Badge
              key={spec}
              variant="secondary"
              className="h-6 rounded-sm bg-muted px-2 text-[11px] text-soft"
            >
              {spec}
            </Badge>
          ))}
        </div>
        <p className="text-xs text-faint">{formatTimestamp(job.createdAt)}</p>
      </div>
      <div className="flex shrink-0 flex-col gap-1.5">
        <a
          href={`${output.url}&download`}
          aria-label="Download"
          className={cn(
            buttonVariants({ variant: "secondary", size: "icon" }),
            "rounded-md"
          )}
        >
          <DownloadIcon />
        </a>
        {remove}
      </div>
    </li>
  )
}

/** Text to Speech: a script, a voice and a model, and the clips made so far. */
export function AudioStudio() {
  const jobs = useJobs("audio")
  const [script, setScript] = useState("")
  const [voice, setVoice] = useState(VOICES[0].id)
  const [modelId, setModelId] = useState(SPEECH_MODELS[0].id)

  const model = getSpeechModel(modelId)!
  const settings: AudioSettings = {
    kind: "audio",
    prompt: script.trim(),
    model: model.id,
    voice,
  }

  return (
    <StudioLayout>
      <Rail>
        <div className="flex shrink-0 border-b">
          <h1 className="flex h-9 items-center border-b-2 border-primary text-sm font-semibold">
            Text to Speech
          </h1>
        </div>

        <InputGroup className="min-h-50 shrink-0 rounded-xl">
          <InputGroupAddon align="block-start" className="px-3 pt-3">
            <Label htmlFor="script" className="text-xs/4 text-muted-foreground">
              Script
            </Label>
          </InputGroupAddon>
          <InputGroupTextarea
            id="script"
            value={script}
            maxLength={SPEECH_MAX_CHARS}
            onChange={(event) => setScript(event.target.value)}
            placeholder="Type what the voice should say"
            className="px-3 py-1.5 text-sm/5.25 placeholder:text-faint md:text-sm/5.25"
          />
          <InputGroupAddon
            align="block-end"
            className="justify-end px-3 pb-2.5 text-[11px] text-faint tabular-nums"
          >
            {script.length.toLocaleString()} / {SPEECH_MAX_CHARS.toLocaleString()}
          </InputGroupAddon>
        </InputGroup>

        <section className="flex shrink-0 flex-col gap-2 rounded-xl border bg-card p-2.5">
          <h2 className="text-xs/4 font-semibold">Voice</h2>
          <ToggleGroup
            value={[voice]}
            onValueChange={([next]) => next && setVoice(next as string)}
            spacing={1.5}
            aria-label="Voice"
            className="grid w-full grid-cols-2"
          >
            {VOICES.map((candidate) => (
              <ToggleGroupItem
                key={candidate.id}
                value={candidate.id}
                className="group/voice h-13 justify-start gap-2.5 rounded-[10px] border-[1.5px] border-transparent bg-muted px-2.5 aria-pressed:border-primary aria-pressed:bg-muted"
              >
                <span
                  aria-hidden="true"
                  className="size-6.5 shrink-0 rounded-[7px]"
                  style={{ backgroundColor: candidate.color }}
                />
                <span className="flex min-w-0 flex-col items-start gap-px">
                  <span className="font-heading text-[13px] font-bold uppercase group-aria-pressed/voice:text-primary">
                    {candidate.name}
                  </span>
                  <span className="truncate text-[11px] font-normal text-muted-foreground">
                    {candidate.tone}
                  </span>
                </span>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </section>

        <OptionSelect
          stacked
          label="Model"
          value={model.id}
          onValueChange={setModelId}
          options={SPEECH_MODELS.map((candidate) => ({
            value: candidate.id,
            label: candidate.name,
            description: candidate.description,
            price: {
              credits: toCredits(1000 * candidate.usdPerChar),
              suffix: "/ 1k chars",
            },
          }))}
        />

        <GenerateButton
          settings={settings.prompt ? settings : null}
          onStarted={() => setScript("")}
        />
      </Rail>

      <Panel>
        <PanelHeader>
          <h2 className="font-heading text-lg/5.5 font-bold uppercase">History</h2>
        </PanelHeader>
        {jobs.length === 0 ? (
          <Empty className="flex-1">
            <EmptyHeader>
              <EmptyTitle className="font-heading font-bold uppercase">
                Ready to give your scene a voice?
              </EmptyTitle>
              <EmptyDescription>
                Voiceovers your organization records show up here.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <ScrollArea className="min-h-0 flex-1">
            <ul className="flex flex-col gap-2.5 px-4 pb-4">
              {jobs.map((job) => (
                <Clip key={job.id} job={job} />
              ))}
            </ul>
          </ScrollArea>
        )}
      </Panel>
    </StudioLayout>
  )
}

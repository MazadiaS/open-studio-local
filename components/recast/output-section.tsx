"use client"

import { PlayIcon } from "lucide-react"

import { busy, Chip, Section, type Draft, type Edit } from "@/components/recast/shared"
import { maskState } from "@/components/recast/swap-tab"
import { OptionSelect } from "@/components/studio/option-select"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { estimateRun, formatMinutes } from "@/lib/recast/estimate"
import { autoPlan, restyleHasChange, restyleUsesKeyframe } from "@/lib/recast/prompts"
import { framesFor, upscaleSize } from "@/lib/recast/sizes"
import type { RecastView, Resolution } from "@/lib/recast/types"

/** What stops a generate right now (the server checks the same and more). */
function problems(recast: RecastView, draft: Draft) {
  const list: string[] = []
  if (!recast.work) list.push("Prepare the clip.")
  if (recast.missing.vace.length) list.push(`The :8190 ComfyUI is missing: ${recast.missing.vace.join(", ")}.`)
  if (draft.resolution !== "480p" && recast.missing.upscale.length) list.push(`${draft.resolution} needs SeedVR2: ${recast.missing.upscale.join(", ")}.`)
  if (draft.mode === "swap") {
    if (!draft.targets.length) list.push("Add a target.")
    for (const target of draft.targets) {
      const name = target.label || "a target"
      const state = maskState(recast, target)
      if (!target.refIds.length) list.push(`Pick a reference picture for “${name}”.`)
      if (state === "none") list.push(`Track “${name}”.`)
      if (state === "tracking") list.push(`Wait for “${name}” to be tracked.`)
      if (state === "stale") list.push(`Track “${name}” again (its points changed).`)
      if (target.engine === "animate" && recast.missing.animate.length) list.push(`Body + face needs Wan2.2-Animate: ${recast.missing.animate.join(", ")}.`)
    }
  }
  if (draft.mode === "restyle" && !recast.keyframe && !restyleHasChange({ ...draft }, recast.refs)) {
    list.push("Pick a style, a scene or characters, write a prompt, or add a keyframe.")
  }
  if (draft.mode === "auto" && !autoPlan(recast.refs).used.length) list.push("Add reference pictures.")
  if (!draft.consent) list.push("Tick the consent box.")
  return list
}

/** Step 4: resolution, versions, the GPU-time estimate, consent, Generate. */
export function OutputSection({
  recast,
  draft,
  edit,
  onGenerate,
}: {
  recast: RecastView
  draft: Draft
  edit: Edit
  onGenerate: () => void
}) {
  const frames = recast.work?.frames ?? framesFor(draft.trim.end - draft.trim.start)
  const width = recast.work?.width ?? 832
  const height = recast.work?.height ?? 480
  const estimate = estimateRun({
    mode: draft.mode,
    resolution: draft.resolution,
    frames,
    engines: draft.targets.map((target) => target.engine),
    needsKeyframe:
      draft.mode === "restyle" &&
      restyleUsesKeyframe(
        { prompt: draft.prompt, style: draft.style, styleRef: draft.styleRef, scene: draft.scene, cast: draft.cast },
        recast.refs,
        Boolean(recast.keyframe)
      ) &&
      !recast.keyframe,
  })
  const blockers = problems(recast, draft)
  const queued = recast.tasks.some((task) => busy(task) && task.action === "generate")
  const sizeOf = (resolution: Resolution) => {
    if (resolution === "480p") return `${width}x${height}`
    const size = upscaleSize(width, height, resolution)
    return `${size.width}x${size.height}`
  }

  return (
    <Section n={4} title="Output">
      <div className="flex flex-wrap items-end gap-4">
        <label className="flex flex-col gap-1 text-xs">
          <span className="font-semibold">Resolution</span>
          <OptionSelect
            label="Resolution"
            value={draft.resolution}
            options={(["480p", "720p", "1080p"] as const).map((resolution) => ({
              value: resolution,
              label: `${resolution} (${sizeOf(resolution)})`,
              description: resolution === "480p" ? "The working size" : "Upscaled with SeedVR2 after the passes",
              disabled: resolution !== "480p" && recast.missing.upscale.length > 0,
            }))}
            onValueChange={(resolution) => edit((d) => void (d.resolution = resolution))}
            className="w-56"
          />
        </label>
        <div className="flex flex-col gap-1 text-xs">
          <span className="font-semibold">Versions (different seeds)</span>
          <div className="flex gap-1.5">
            {[1, 2, 3, 4].map((count) => (
              <Chip key={count} active={draft.versions === count} onClick={() => edit((d) => void (d.versions = count))} className="w-9 text-center">
                {count}
              </Chip>
            ))}
          </div>
        </div>
        <div className="flex flex-col gap-0.5 text-xs">
          <span className="font-semibold">
            GPU time {formatMinutes(estimate.minutes * draft.versions)}
            {draft.versions > 1 ? ` (${formatMinutes(estimate.minutes)} each)` : ""}
          </span>
          <details>
            <summary className="cursor-pointer text-muted-foreground select-none">How it adds up</summary>
            <ul className="mt-1 text-muted-foreground">
              {estimate.parts.map((part) => (
                <li key={part.label}>
                  {part.label}: {formatMinutes(part.minutes)}
                </li>
              ))}
              <li>Measured on the RTX 3060; one task runs at a time, after other work already queued.</li>
            </ul>
          </details>
        </div>
      </div>

      <label className="flex items-start gap-2 text-xs/5">
        <input type="checkbox" checked={draft.consent} onChange={(event) => edit((d) => void (d.consent = event.target.checked))} className="mt-1" />
        <span>
          I may use this clip, and the people it turns into are fictional characters or people who agreed to it. Results are
          for this PC; label them as AI-made when you share them.
        </span>
      </label>

      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={onGenerate} disabled={blockers.length > 0} className="h-10 gap-2 px-4 font-semibold">
          {queued ? <Spinner /> : <PlayIcon />} Generate {draft.versions > 1 ? `${draft.versions} versions` : ""}
        </Button>
        {blockers.length > 0 && <span className="text-xs text-muted-foreground">{blockers[0]}</span>}
      </div>
    </Section>
  )
}

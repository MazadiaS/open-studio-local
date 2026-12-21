"use client"

import { useState } from "react"
import { RefreshCwIcon, Trash2Icon, UploadIcon, WandSparklesIcon } from "lucide-react"

import { KIND_LABELS } from "@/components/recast/refs-section"
import { busy, Chip, fileUrl, PromptPreview, type Draft, type Edit } from "@/components/recast/shared"
import { OptionSelect } from "@/components/studio/option-select"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { SCENES, STYLES } from "@/lib/recast/presets"
import {
  AUTO_MAX_REFS,
  autoKeyframePrompt,
  autoPlan,
  autoVideoPrompt,
  restyleKeyframePrompt,
  restyleTextPrompt,
  restyleUsesKeyframe,
  restyleVideoPrompt,
} from "@/lib/recast/prompts"
import type { RecastView, Ref } from "@/lib/recast/types"
import { cn } from "@/lib/utils"

const MAX_CAST = 4

/** Restyle mode: the whole clip in a new look; motion and camera from the clip, the look from a keyframe. */
export function RestyleTab({
  recast,
  draft,
  edit,
  onKeyframe,
  onChanged,
  setError,
}: {
  recast: RecastView
  draft: Draft
  edit: Edit
  onKeyframe: () => void
  onChanged: (recast: RecastView) => void
  setError: (error?: string) => void
}) {
  const [uploading, setUploading] = useState(false)
  const characters = recast.refs.filter((ref) => ref.kind === "character")
  const stylePictures = recast.refs.filter((ref) => ref.kind === "style")
  const making = recast.tasks.some((task) => busy(task) && task.action === "keyframe")
  const settings = { ...draft, refs: recast.refs }
  const textOnly = !restyleUsesKeyframe(settings, recast.refs, Boolean(recast.keyframe))

  async function keyframeFile(method: "POST" | "DELETE", file?: File) {
    setError(undefined)
    setUploading(true)
    let body: FormData | undefined
    if (file) {
      body = new FormData()
      body.append("file", file)
    }
    const response = await fetch(`/api/recasts/${recast.id}/keyframe`, { method, body }).catch(() => null)
    const result = await response?.json().catch(() => ({}))
    setUploading(false)
    if (!response?.ok) return setError(result?.error ?? "That did not work.")
    onChanged(result.recast)
  }

  return (
    <div className="flex flex-col gap-5">
      <p className="text-xs text-muted-foreground">
        The clip keeps its motion and camera (followed through an edge map). With characters or a style picture the look
        comes from a keyframe, the first frame redrawn with Qwen-Image-Edit: make it, re-roll it until you like it, then
        generate. With only a style or scene no keyframe is needed: the video model paints the look from the text, so
        then say in the prompt what is in the clip (who, what they do, where).
      </p>

      <div className="flex flex-col gap-2">
        <span className="text-xs font-semibold">Style</span>
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 lg:grid-cols-7">
          <Chip active={!draft.style} onClick={() => edit((d) => void (d.style = ""))}>
            No preset
          </Chip>
          {STYLES.map((style) => (
            <Chip key={style.id} active={draft.style === style.id} onClick={() => edit((d) => void (d.style = style.id))}>
              {style.label}
            </Chip>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap gap-3">
        <label className="flex flex-col gap-1 text-xs">
          <span className="font-semibold">My style picture</span>
          <OptionSelect
            label="My style picture"
            value={draft.styleRef ?? ""}
            options={[
              { value: "", label: stylePictures.length ? "None" : "None (add a Style picture)" },
              ...stylePictures.map((ref) => ({ value: ref.id, label: ref.name || "Style picture" })),
            ]}
            onValueChange={(value) => edit((d) => void (d.styleRef = value || undefined))}
            className="w-56"
          />
        </label>
        <label className="flex flex-col gap-1 text-xs">
          <span className="font-semibold">Scene</span>
          <OptionSelect
            label="Scene"
            value={draft.scene}
            options={[{ value: "", label: "Keep the place" }, ...SCENES.map((scene) => ({ value: scene.id, label: scene.label }))]}
            onValueChange={(value) => edit((d) => void (d.scene = value))}
            className="w-56"
          />
        </label>
        <div className="flex flex-col gap-1 text-xs">
          <span className="font-semibold">Structure</span>
          <div className="flex gap-1.5">
            <Chip active={draft.structure === "strict"} onClick={() => edit((d) => void (d.structure = "strict"))}>
              Strict (sharp edges)
            </Chip>
            <Chip active={draft.structure === "loose"} onClick={() => edit((d) => void (d.structure = "loose"))}>
              Loose (soft edges)
            </Chip>
          </div>
          {textOnly && <span className="text-[11px] text-muted-foreground">Without a keyframe the sharp edges are always used.</span>}
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <span className="text-xs font-semibold">
          Put in characters ({draft.cast.length}/{MAX_CAST})
        </span>
        {characters.length ? (
          <div className="flex flex-wrap gap-2">
            {characters.map((ref) => {
              const on = draft.cast.includes(ref.id)
              return (
                <RefToggle
                  key={ref.id}
                  id={recast.id}
                  ref_={ref}
                  on={on}
                  disabled={!on && draft.cast.length >= MAX_CAST}
                  onClick={() => edit((d) => void (d.cast = on ? d.cast.filter((id) => id !== ref.id) : [...d.cast, ref.id]))}
                />
              )
            })}
          </div>
        ) : (
          <span className="text-xs text-muted-foreground">Add Character pictures above to put them into the clip.</span>
        )}
      </div>

      <label className="flex flex-col gap-1 text-xs">
        <span className="font-semibold">{textOnly ? "What is in the clip? (needed without a keyframe)" : "Prompt (optional)"}</span>
        <Textarea
          value={draft.prompt}
          onChange={(event) => edit((d) => void (d.prompt = event.target.value))}
          placeholder={textOnly ? "e.g. “a man dances in a small shop full of shelves”" : "Anything to add, e.g. “golden evening light, light snow falling”"}
          rows={2}
        />
      </label>

      <div className="flex flex-col gap-2 rounded-xl border bg-card p-3">
        <span className="text-xs font-semibold">Keyframe</span>
        {recast.first ? (
          <div className="grid grid-cols-2 gap-2">
            <figure className="flex flex-col gap-1">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={fileUrl(recast.id, recast.first, recast.updatedAt)} alt="First frame" className="w-full rounded-lg" />
              <figcaption className="text-[11px] text-muted-foreground">First frame</figcaption>
            </figure>
            <figure className="flex flex-col gap-1">
              {recast.keyframe ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={fileUrl(recast.id, recast.keyframe.file)} alt="Keyframe" className="w-full rounded-lg object-cover" />
              ) : (
                <div className="flex aspect-video items-center justify-center rounded-lg bg-muted text-xs text-muted-foreground">
                  {making ? <Spinner /> : "No keyframe yet"}
                </div>
              )}
              <figcaption className="text-[11px] text-muted-foreground">
                {recast.keyframe ? (recast.keyframe.source === "upload" ? "Your picture" : `Keyframe, seed ${recast.keyframe.seed}`) : "Keyframe"}
              </figcaption>
            </figure>
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">Prepare the clip first.</p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" onClick={onKeyframe} disabled={!recast.work || making} className="gap-1.5">
            {making ? <Spinner /> : recast.keyframe ? <RefreshCwIcon /> : <WandSparklesIcon />}
            {recast.keyframe ? "Re-roll keyframe" : "Make keyframe"}
          </Button>
          <label className={cn("inline-flex cursor-pointer", (!recast.work || uploading) && "pointer-events-none opacity-50")}>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="sr-only"
              onChange={(event) => {
                const file = event.target.files?.[0]
                if (file) void keyframeFile("POST", file)
                event.target.value = ""
              }}
            />
            <span className="inline-flex h-7 items-center gap-1 rounded-lg bg-secondary px-2.5 text-[0.8rem] font-medium">
              <UploadIcon className="size-3.5" /> Use my own picture
            </span>
          </label>
          {recast.keyframe && (
            <Button size="sm" variant="ghost" onClick={() => void keyframeFile("DELETE")} disabled={uploading}>
              <Trash2Icon /> Remove
            </Button>
          )}
          <span className="text-[11px] text-muted-foreground">Re-roll after changing the choices above; every version uses this keyframe.</span>
        </div>
        {textOnly ? (
          <PromptPreview label="Video prompt (VACE, no keyframe)" text={restyleTextPrompt(settings)} />
        ) : (
          <>
            <PromptPreview label="Keyframe instruction (Qwen-Image-Edit)" text={restyleKeyframePrompt(settings, recast.refs)} />
            <PromptPreview label="Video prompt (VACE)" text={restyleVideoPrompt(settings, recast.refs)} />
          </>
        )}
      </div>
    </div>
  )
}

/** Auto mode: every reference does what its kind says; a keyframe per version, then the restyle engine. */
export function AutoTab({ recast, draft, edit }: { recast: RecastView; draft: Draft; edit: Edit }) {
  const plan = autoPlan(recast.refs)
  const role = (ref: Ref) => (plan.sheet.includes(ref) ? "goes in" : ref === plan.third ? (ref.kind === "location" ? "the place" : "the look") : "")
  return (
    <div className="flex flex-col gap-4">
      <p className="text-xs text-muted-foreground">
        Uses the reference pictures as they are: characters, outfits and objects go into the clip (side by side on one sheet),
        a location becomes the place (else a style picture sets the look). Each version makes its own keyframe, then follows
        the clip&apos;s motion like Restyle. Up to {AUTO_MAX_REFS} pictures.
      </p>
      {recast.refs.length ? (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap gap-2">
            {plan.used.map((ref) => (
              <figure key={ref.id} className="flex w-20 flex-col gap-1">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={fileUrl(recast.id, ref.file)} alt={ref.name} className="aspect-square w-full rounded-md bg-muted object-cover" />
                <figcaption className="truncate text-[11px]">
                  {ref.name || KIND_LABELS[ref.kind]} <span className="text-muted-foreground">· {role(ref)}</span>
                </figcaption>
              </figure>
            ))}
          </div>
          {plan.unused.length > 0 && (
            <p className="text-xs text-muted-foreground">
              Not used: {plan.unused.map((ref) => ref.name || KIND_LABELS[ref.kind]).join(", ")} (only {plan.sheet.length} for the
              sheet and one place or style picture fit).
            </p>
          )}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">Add reference pictures above.</p>
      )}
      <label className="flex flex-col gap-1 text-xs">
        <span className="font-semibold">Prompt (optional)</span>
        <Textarea
          value={draft.prompt}
          onChange={(event) => edit((d) => void (d.prompt = event.target.value))}
          placeholder="Anything to add"
          rows={2}
        />
      </label>
      <PromptPreview label="Keyframe instruction (Qwen-Image-Edit)" text={autoKeyframePrompt(recast.refs, draft.prompt)} />
      <PromptPreview label="Video prompt (VACE)" text={autoVideoPrompt(recast.refs, draft.prompt)} />
    </div>
  )
}

function RefToggle({ id, ref_, on, disabled, onClick }: { id: string; ref_: Ref; on: boolean; disabled: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "flex w-20 flex-col gap-1 rounded-lg border-2 p-1 text-left disabled:opacity-40",
        on ? "border-primary" : "border-transparent"
      )}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={fileUrl(id, ref_.file)} alt="" className="aspect-square w-full rounded-md bg-muted object-cover" />
      <span className="truncate text-[11px]">{ref_.name || "Character"}</span>
    </button>
  )
}

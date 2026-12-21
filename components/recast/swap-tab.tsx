"use client"

import { useState } from "react"
import { CrosshairIcon, PlusIcon, Trash2Icon, Undo2Icon } from "lucide-react"

import { KIND_LABELS } from "@/components/recast/refs-section"
import { busy, Chip, fileUrl, PromptPreview, type Draft, type Edit } from "@/components/recast/shared"
import { OptionSelect } from "@/components/studio/option-select"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { estimateMask, formatMinutes } from "@/lib/recast/estimate"
import { animatePrompt, swapPrompt } from "@/lib/recast/prompts"
import { TARGET_KINDS, type Point, type RecastView, type TargetKind } from "@/lib/recast/types"
import { cn } from "@/lib/utils"

const MAX_TARGETS = 6
const MAX_POINTS = 12
const MAX_TARGET_REFS = 4

type DraftTarget = Draft["targets"][number]

const samePoints = (a: Point[], b: Point[]) => a.length === b.length && a.every((point, index) => point.x === b[index].x && point.y === b[index].y)

/** Where a target's mask stands: none, being tracked, tracked, or made from other points. */
export function maskState(recast: RecastView, target: DraftTarget) {
  if (recast.tasks.some((task) => busy(task) && task.action === "mask" && task.targetId === target.id)) return "tracking" as const
  const mask = recast.targets.find((candidate) => candidate.id === target.id)?.mask
  if (!mask) return "none" as const
  return samePoints(mask.points, target.points) && samePoints(mask.negative, target.negative) ? ("tracked" as const) : ("stale" as const)
}

const KIND_HINTS: Record<TargetKind, string> = {
  character: "Click the person. They become the character in the reference picture.",
  outfit: "Click the clothes (exclude the face with a red point). They become the outfit in the reference picture.",
  object: "Click the object. It becomes the one in the reference picture.",
  location: "Click the people to KEEP. Everything else becomes the place in the reference picture.",
}

/** Swap mode: targets picked on the first frame, tracked with SAM2, each repainted from its references. */
export function SwapTab({
  recast,
  draft,
  edit,
  onTrack,
}: {
  recast: RecastView
  draft: Draft
  edit: Edit
  onTrack: (targetId: string) => void
}) {
  const [active, setActive] = useState<string | undefined>(draft.targets[0]?.id)
  const [exclude, setExclude] = useState(false)
  const [showMask, setShowMask] = useState(true)
  const work = recast.work
  const target = draft.targets.find((candidate) => candidate.id === active) ?? draft.targets[0]
  const mask = target ? recast.targets.find((candidate) => candidate.id === target.id)?.mask : undefined

  const change = (id: string, update: (target: DraftTarget) => void) =>
    edit((d) => {
      const found = d.targets.find((candidate) => candidate.id === id)
      if (found) update(found)
    })

  function add() {
    const id = `t${Date.now().toString(36)}`
    edit((d) =>
      void d.targets.push({
        id,
        label: `Target ${d.targets.length + 1}`,
        kind: "outfit",
        points: [],
        negative: [],
        refIds: [],
        prompt: "",
        engine: "vace",
      })
    )
    setActive(id)
  }

  if (!work || !recast.first) return <p className="text-sm text-muted-foreground">Prepare the clip first: targets are picked on its first frame.</p>

  return (
    <div className="flex flex-col gap-4">
      <p className="text-xs text-muted-foreground">
        Each target is one pass over the whole clip, in this order: pick it on the first frame, track it, give it a reference
        picture. Only what is inside its tracked mask is repainted; the rest of the picture stays as it is.
      </p>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="flex flex-col gap-2">
          {target ? (
            <>
              <PointPicker
                image={fileUrl(recast.id, recast.first, recast.updatedAt)}
                overlay={mask && showMask ? fileUrl(recast.id, mask.overlay, mask.at) : undefined}
                width={work.width}
                height={work.height}
                points={target.points}
                negative={target.negative}
                onAdd={(point, negative) =>
                  change(target.id, (t) => {
                    const list = negative || exclude ? t.negative : t.points
                    if (t.points.length + t.negative.length < MAX_POINTS * 2 && list.length < MAX_POINTS) list.push(point)
                  })
                }
              />
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Chip active={!exclude} onClick={() => setExclude(false)}>
                  <span className="mr-1 inline-block size-2 rounded-full bg-green-500" /> Include
                </Chip>
                <Chip active={exclude} onClick={() => setExclude(true)}>
                  <span className="mr-1 inline-block size-2 rounded-full bg-red-500" /> Exclude
                </Chip>
                <span className="text-muted-foreground">Shift-click also excludes.</span>
                <Button
                  size="xs"
                  variant="ghost"
                  onClick={() =>
                    change(target.id, (t) => {
                      // Undo the last point of the kind being placed (the other kind if there is none).
                      if (exclude ? t.negative.length : !t.points.length) t.negative.pop()
                      else t.points.pop()
                    })
                  }
                  disabled={!target.points.length && !target.negative.length}
                >
                  <Undo2Icon /> Undo
                </Button>
                <Button
                  size="xs"
                  variant="ghost"
                  onClick={() =>
                    change(target.id, (t) => {
                      t.points = []
                      t.negative = []
                    })
                  }
                  disabled={!target.points.length && !target.negative.length}
                >
                  Clear
                </Button>
                {mask && (
                  <label className="ml-auto flex items-center gap-1.5">
                    <input type="checkbox" checked={showMask} onChange={(event) => setShowMask(event.target.checked)} />
                    Show the tracked mask
                  </label>
                )}
              </div>
              <p className="text-xs text-muted-foreground">{KIND_HINTS[target.kind]}</p>
            </>
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={fileUrl(recast.id, recast.first, recast.updatedAt)} alt="First frame" className="w-full rounded-lg" />
          )}
        </div>

        <div className="flex flex-col gap-2">
          {draft.targets.map((candidate, index) => (
            <TargetCard
              key={candidate.id}
              n={index + 1}
              recast={recast}
              target={candidate}
              selected={candidate.id === target?.id}
              onSelect={() => setActive(candidate.id)}
              change={(update) => change(candidate.id, update)}
              onDelete={() => edit((d) => void (d.targets = d.targets.filter((t) => t.id !== candidate.id)))}
              onTrack={() => onTrack(candidate.id)}
            />
          ))}
          <Button variant="secondary" onClick={add} disabled={draft.targets.length >= MAX_TARGETS} className="self-start">
            <PlusIcon /> Add a target
          </Button>
          {draft.targets.length >= MAX_TARGETS && <p className="text-xs text-muted-foreground">Up to {MAX_TARGETS} targets.</p>}
        </div>
      </div>
    </div>
  )
}

function TargetCard({
  n,
  recast,
  target,
  selected,
  onSelect,
  change,
  onDelete,
  onTrack,
}: {
  n: number
  recast: RecastView
  target: DraftTarget
  selected: boolean
  onSelect: () => void
  change: (update: (target: DraftTarget) => void) => void
  onDelete: () => void
  onTrack: () => void
}) {
  const state = maskState(recast, target)
  const frames = recast.work?.frames ?? 0
  const prompt = target.engine === "animate" ? animatePrompt(target, recast.refs) : swapPrompt(target, recast.refs)
  return (
    <div
      onClick={onSelect}
      className={cn("flex flex-col gap-2 rounded-xl border bg-card p-2.5", selected ? "border-primary" : "cursor-pointer")}
    >
      <div className="flex items-center gap-2">
        <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-secondary text-[11px] font-semibold">{n}</span>
        <Input
          value={target.label}
          onChange={(event) => change((t) => void (t.label = event.target.value))}
          aria-label="Target name"
          className="h-7 text-xs"
        />
        <Badge variant={state === "tracked" ? "default" : state === "stale" ? "destructive" : "secondary"} className="shrink-0">
          {state === "tracking" ? "tracking" : state === "tracked" ? "tracked" : state === "stale" ? "points changed" : "not tracked"}
        </Badge>
        <Button size="icon-xs" variant="ghost" onClick={onDelete} aria-label="Delete target">
          <Trash2Icon />
        </Button>
      </div>
      <div className="flex flex-wrap gap-2">
        <OptionSelect
          label="What it is"
          value={target.kind}
          options={TARGET_KINDS.map((kind) => ({ value: kind, label: KIND_LABELS[kind] }))}
          onValueChange={(kind) =>
            change((t) => {
              t.kind = kind
              if (kind !== "character") t.engine = "vace"
            })
          }
          className="h-8 w-32 data-[size=default]:h-8"
        />
        {target.kind === "character" && (
          <OptionSelect
            label="Engine"
            value={target.engine}
            options={[
              { value: "vace", label: "Repaint (VACE)", description: "Repaints inside the tracked mask" },
              { value: "animate", label: "Body + face (Wan2.2-Animate)", description: "Re-animates the person with the reference's look" },
            ]}
            onValueChange={(engine) => change((t) => void (t.engine = engine))}
            className="h-8 w-56 data-[size=default]:h-8"
          />
        )}
      </div>
      {selected && (
        <>
          <div className="flex flex-col gap-1">
            <span className="text-[11px] text-muted-foreground">
              Reference pictures ({target.refIds.length}/{MAX_TARGET_REFS}; several become one sheet)
            </span>
            {recast.refs.length ? (
              <div className="flex flex-wrap gap-1.5">
                {recast.refs.map((ref) => {
                  const on = target.refIds.includes(ref.id)
                  return (
                    <button
                      key={ref.id}
                      type="button"
                      aria-pressed={on}
                      title={`${ref.name} (${KIND_LABELS[ref.kind]})`}
                      disabled={!on && target.refIds.length >= MAX_TARGET_REFS}
                      onClick={() =>
                        change((t) => void (t.refIds = on ? t.refIds.filter((id) => id !== ref.id) : [...t.refIds, ref.id]))
                      }
                      className={cn(
                        "size-12 overflow-clip rounded-md border-2 bg-muted disabled:opacity-40",
                        on ? "border-primary" : "border-transparent"
                      )}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={fileUrl(recast.id, ref.file)} alt={ref.name} className="size-full object-cover" />
                    </button>
                  )
                })}
              </div>
            ) : (
              <span className="text-xs text-muted-foreground">Add reference pictures above.</span>
            )}
          </div>
          <Input
            value={target.prompt}
            onChange={(event) => change((t) => void (t.prompt = event.target.value))}
            placeholder="Becomes… e.g. “a long deep-red velvet robe with gold embroidery” (optional)"
            aria-label="What it becomes"
            className="h-8 text-xs"
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" onClick={onTrack} disabled={!target.points.length || state === "tracking"} className="gap-1.5">
              {state === "tracking" ? <Spinner /> : <CrosshairIcon />} {state === "none" ? "Track" : "Track again"}
            </Button>
            <span className="text-[11px] text-muted-foreground">
              SAM2 through all {frames} frames, {formatMinutes(estimateMask(frames))}
              {state === "stale" ? ". The points changed since it was tracked: track again before generating." : ""}
            </span>
          </div>
          <PromptPreview label="Prompt for this target" text={prompt} />
        </>
      )}
    </div>
  )
}

/** The first frame (or the tracked overlay) with the target's points; a click adds one. */
function PointPicker({
  image,
  overlay,
  width,
  height,
  points,
  negative,
  onAdd,
}: {
  image: string
  overlay?: string
  width: number
  height: number
  points: Point[]
  negative: Point[]
  onAdd: (point: Point, negative: boolean) => void
}) {
  const radius = Math.max(5, Math.round(width / 110))
  return (
    <div className="relative overflow-clip rounded-lg bg-black" style={{ aspectRatio: `${width} / ${height}` }}>
      {overlay ? (
        <video src={overlay} autoPlay loop muted playsInline className="absolute inset-0 size-full" />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={image} alt="First frame" className="absolute inset-0 size-full" />
      )}
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="absolute inset-0 size-full cursor-crosshair"
        role="img"
        aria-label="Click to add a point"
        onClick={(event) => {
          const box = event.currentTarget.getBoundingClientRect()
          const x = Math.round(((event.clientX - box.left) / box.width) * width)
          const y = Math.round(((event.clientY - box.top) / box.height) * height)
          if (x >= 0 && y >= 0 && x < width && y < height) onAdd({ x, y }, event.shiftKey)
        }}
      >
        {points.map((point, index) => (
          <circle key={`p${index}`} cx={point.x} cy={point.y} r={radius} fill="#22c55e" stroke="white" strokeWidth={2} />
        ))}
        {negative.map((point, index) => (
          <circle key={`n${index}`} cx={point.x} cy={point.y} r={radius} fill="#ef4444" stroke="white" strokeWidth={2} />
        ))}
      </svg>
    </div>
  )
}

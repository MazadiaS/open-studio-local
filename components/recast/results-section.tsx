"use client"

import { useEffect, useRef, useState } from "react"
import { DownloadIcon, PauseIcon, PlayIcon, RotateCcwIcon, Trash2Icon, XIcon } from "lucide-react"

import { busy, Chip, fileUrl, Section, seconds } from "@/components/recast/shared"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import { Spinner } from "@/components/ui/spinner"
import { getScenePreset, getStylePreset } from "@/lib/recast/presets"
import type { RecastView, Run } from "@/lib/recast/types"

const MODE_LABELS = { restyle: "Restyle", swap: "Swap", auto: "Auto" } as const

/** What a run was asked to do, in a few words. */
function summary(run: Run) {
  const settings = run.settings
  if (run.mode === "swap") return settings.targets.map((target) => target.label || target.kind).join(" → ")
  if (run.mode === "auto") return `${settings.refs.length} reference picture${settings.refs.length === 1 ? "" : "s"}`
  return [getStylePreset(settings.style)?.label, getScenePreset(settings.scene)?.label, settings.prompt].filter(Boolean).join(" · ")
}

/** How far a running run is, 0-1 (windows over all passes; the upscale counts as one more pass). */
function progressOf(run: Run) {
  if (!run.pass || !run.window) return 0
  const passes = run.passes + (run.resolution === "480p" ? 0 : 1)
  return Math.min(1, ((run.pass - 1) * run.windows + (run.window - 1)) / Math.max(1, passes * run.windows))
}

/** Step 5: every version, newest first, with its result next to the clip. */
export function ResultsSection({
  recast,
  onCancel,
  onDelete,
  onRetry,
}: {
  recast: RecastView
  onCancel: (task: string) => void
  onDelete: (run: string) => void
  onRetry: (run: string) => void
}) {
  const runs = [...recast.runs].sort((a, b) => b.createdAt - a.createdAt)
  return (
    <Section n={5} title="Results" done={runs.some((run) => run.status === "done")} aside={runs.length ? `${runs.length} version(s)` : undefined}>
      {runs.length === 0 ? (
        <p className="text-sm text-muted-foreground">Generated versions show up here.</p>
      ) : (
        <ul className="grid gap-4 xl:grid-cols-2">
          {runs.map((run) => (
            <RunCard key={run.id} recast={recast} run={run} onCancel={onCancel} onDelete={onDelete} onRetry={onRetry} />
          ))}
        </ul>
      )}
    </Section>
  )
}

function RunCard({
  recast,
  run,
  onCancel,
  onDelete,
  onRetry,
}: {
  recast: RecastView
  run: Run
  onCancel: (task: string) => void
  onDelete: (run: string) => void
  onRetry: (run: string) => void
}) {
  const task = [...recast.tasks].reverse().find((candidate) => candidate.runId === run.id)
  const active = task && busy(task)
  return (
    <li className="flex flex-col gap-3 rounded-xl border bg-card p-3">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <Badge variant={run.status === "done" ? "default" : run.status === "error" ? "destructive" : "secondary"}>{run.status}</Badge>
        <span className="font-semibold">
          {MODE_LABELS[run.mode]} · {run.resolution}
        </span>
        <span className="truncate text-muted-foreground">{summary(run)}</span>
        <span className="text-faint">
          seed {run.seed} · {new Date(run.createdAt).toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" })}
        </span>
        <span className="ml-auto flex gap-1">
          {active && task && (
            <Button size="xs" variant="ghost" onClick={() => onCancel(task.id)} disabled={task.cancelRequested}>
              <XIcon /> {task.cancelRequested ? "Stopping…" : "Stop"}
            </Button>
          )}
          {!active && (run.status === "error" || run.status === "cancelled") && (
            <Button size="xs" variant="ghost" onClick={() => onRetry(run.id)} title="Runs it again; finished windows and parts are kept">
              <RotateCcwIcon /> Try again
            </Button>
          )}
          {!active && (
            <Button size="xs" variant="ghost" onClick={() => onDelete(run.id)}>
              <Trash2Icon /> Delete
            </Button>
          )}
        </span>
      </div>

      {run.status === "running" && (
        <div className="flex flex-col gap-1.5">
          <Progress value={Math.round(progressOf(run) * 100)} />
          <span className="flex items-center gap-2 text-xs text-muted-foreground">
            <Spinner className="size-3.5" /> {task?.step ?? "working"}
          </span>
        </div>
      )}
      {run.status === "queued" && (
        <span className="text-xs text-muted-foreground">
          Queued{recast.queueAhead > 0 ? ` (${recast.queueAhead} task(s) of other projects ahead)` : ""}.
        </span>
      )}
      {run.error && <p className="text-xs text-destructive">{run.error}</p>}
      {run.output && <ResultView recast={recast} run={run} output={run.output} />}
    </li>
  )
}

function ResultView({ recast, run, output }: { recast: RecastView; run: Run; output: NonNullable<Run["output"]> }) {
  const [view, setView] = useState<"result" | "side" | "wipe">("result")
  const timings = Object.entries(run.timings ?? {})
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        <Chip active={view === "result"} onClick={() => setView("result")}>
          Result
        </Chip>
        <Chip active={view === "side"} onClick={() => setView("side")}>
          Side by side
        </Chip>
        <Chip active={view === "wipe"} onClick={() => setView("wipe")}>
          Wipe
        </Chip>
        <span className="ml-auto flex gap-1.5">
          <Button size="xs" variant="secondary" render={<a href={fileUrl(recast.id, output.file, run.endedAt, true)} />} nativeButton={false}>
            <DownloadIcon /> Result
          </Button>
          <Button size="xs" variant="secondary" render={<a href={fileUrl(recast.id, output.compare, run.endedAt, true)} />} nativeButton={false}>
            <DownloadIcon /> Compare video
          </Button>
        </span>
      </div>
      {view === "result" && (
        <video
          src={fileUrl(recast.id, output.file, run.endedAt)}
          controls
          preload="metadata"
          className="w-full max-w-3xl rounded-lg bg-black"
          style={{ aspectRatio: `${output.width} / ${output.height}` }}
        />
      )}
      {view === "side" && (
        <video src={fileUrl(recast.id, output.compare, run.endedAt)} controls preload="metadata" className="w-full rounded-lg bg-black" />
      )}
      {view === "wipe" && recast.work && (
        <Wipe
          before={fileUrl(recast.id, recast.work.file, recast.updatedAt)}
          after={fileUrl(recast.id, output.file, run.endedAt)}
          aspect={`${output.width} / ${output.height}`}
        />
      )}
      <p className="text-[11px] text-muted-foreground">
        {output.width}x{output.height} · {output.frames} frames · {seconds(output.seconds)}
        {timings.length > 0 && ` · GPU and export time: ${timings.map(([stage, value]) => `${stage} ${Math.round(value)} s`).join(", ")}`}
      </p>
    </div>
  )
}

/** The result over the clip, split by a handle: left of it the clip, right of it the result. Both play in step. */
function Wipe({ before, after, aspect }: { before: string; after: string; aspect: string }) {
  const [split, setSplit] = useState(50)
  const [playing, setPlaying] = useState(false)
  const [time, setTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const main = useRef<HTMLVideoElement>(null)
  const other = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    const leader = main.current
    const follower = other.current
    if (!leader || !follower) return
    const sync = () => {
      setTime(leader.currentTime)
      if (Math.abs(follower.currentTime - leader.currentTime) > 0.08) follower.currentTime = leader.currentTime
    }
    const play = () => {
      setPlaying(true)
      sync()
      void follower.play().catch(() => undefined)
    }
    const pause = () => {
      setPlaying(false)
      follower.pause()
      sync()
    }
    const meta = () => setDuration(leader.duration || 0)
    leader.addEventListener("play", play)
    leader.addEventListener("pause", pause)
    leader.addEventListener("seeked", sync)
    leader.addEventListener("timeupdate", sync)
    leader.addEventListener("loadedmetadata", meta)
    if (leader.readyState >= 1) meta()
    return () => {
      leader.removeEventListener("play", play)
      leader.removeEventListener("pause", pause)
      leader.removeEventListener("seeked", sync)
      leader.removeEventListener("timeupdate", sync)
      leader.removeEventListener("loadedmetadata", meta)
    }
  }, [])

  return (
    <div className="flex w-full max-w-3xl flex-col gap-2">
      <div
        className="relative cursor-pointer overflow-clip rounded-lg bg-black"
        style={{ aspectRatio: aspect }}
        onClick={() => (main.current?.paused ? void main.current.play() : main.current?.pause())}
      >
        <video ref={main} src={after} preload="metadata" playsInline className="absolute inset-0 size-full" />
        <video
          ref={other}
          src={before}
          muted
          preload="metadata"
          playsInline
          className="pointer-events-none absolute inset-0 size-full"
          style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}
        />
        <div className="pointer-events-none absolute inset-y-0 w-0.5 bg-white/90" style={{ left: `${split}%` }} />
        <span className="pointer-events-none absolute top-2 left-2 rounded bg-black/60 px-1.5 text-[11px] text-white">Clip</span>
        <span className="pointer-events-none absolute top-2 right-2 rounded bg-black/60 px-1.5 text-[11px] text-white">Recast</span>
      </div>
      <div className="flex items-center gap-2 text-xs">
        <Button
          size="icon-sm"
          variant="secondary"
          aria-label={playing ? "Pause" : "Play"}
          onClick={() => (main.current?.paused ? void main.current.play() : main.current?.pause())}
        >
          {playing ? <PauseIcon /> : <PlayIcon />}
        </Button>
        <input
          type="range"
          min={0}
          max={duration || 1}
          step={1 / 16}
          value={time}
          onChange={(event) => {
            if (main.current) main.current.currentTime = Number(event.target.value)
          }}
          aria-label="Time"
          className="min-w-0 flex-1 accent-primary"
        />
        <span className="w-20 shrink-0 text-right text-muted-foreground tabular-nums">
          {time.toFixed(1)} / {duration.toFixed(1)} s
        </span>
      </div>
      <label className="flex items-center gap-2 text-xs text-muted-foreground">
        Wipe
        <input
          type="range"
          min={0}
          max={100}
          value={split}
          onChange={(event) => setSplit(Number(event.target.value))}
          aria-label="Wipe position"
          className="min-w-0 flex-1 accent-primary"
        />
      </label>
    </div>
  )
}

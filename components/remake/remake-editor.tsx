"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { ArrowLeftIcon, CheckIcon, DownloadIcon, PlusIcon, RefreshCwIcon, SaveIcon, XIcon } from "lucide-react"

import { OptionSelect } from "@/components/studio/option-select"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { GENRES, STYLES } from "@/lib/local/presets"
import { keyframePrompt, motionPrompt, renderPrompt, shotCast } from "@/lib/remake/prompts"
import { FPS, h3Length, matchSourceSize, shotFrames, twoPassRemakeSizes, WAN_FPS, wanLength } from "@/lib/remake/sizes"
import type { Character, RemakeView, Shot, Task } from "@/lib/remake/types"
import { cn } from "@/lib/utils"

/** The parts of a remake the member edits here; saved with PATCH. */
type Draft = Pick<
  RemakeView,
  "title" | "scene" | "trim" | "characters" | "consent" | "genre" | "style" | "engine" | "size" | "bars"
> & {
  shots: { index: number; description: string; characters: string[] }[]
  lines: { id: string; text: string; speaker: string | null }[]
}

function draftOf(remake: RemakeView): Draft {
  return {
    title: remake.title,
    scene: remake.scene,
    trim: { ...remake.trim },
    characters: remake.characters.map((character) => ({ ...character, refs: [...character.refs] })),
    consent: remake.consent,
    genre: remake.genre,
    style: remake.style,
    engine: remake.engine,
    size: remake.size,
    bars: remake.bars,
    shots: remake.shots.map((shot) => ({
      index: shot.index,
      description: shot.description,
      characters: [...shot.characters],
    })),
    lines: remake.lines.map((line) => ({ id: line.id, text: line.text, speaker: line.speaker ?? null })),
  }
}

/** The project as it would be with the draft saved (for prompt previews). */
function merged(remake: RemakeView, draft: Draft): RemakeView {
  return {
    ...remake,
    ...draft,
    shots: remake.shots.map((shot) => ({ ...shot, ...draft.shots.find((s) => s.index === shot.index) })),
    lines: remake.lines.map((line) => ({ ...line, ...draft.lines.find((l) => l.id === line.id) })),
  }
}

const seconds = (value: number) => `${value.toFixed(2)} s`
const busy = (task: Task) => task.status === "queued" || task.status === "running"

export function RemakeEditor({ id }: { id: string }) {
  const [remake, setRemake] = useState<RemakeView>()
  const [draft, setDraft] = useState<Draft>()
  const [dirty, setDirty] = useState(false)
  const [error, setError] = useState<string>()
  const [notFound, setNotFound] = useState(false)
  const dirtyRef = useRef(false)

  const markDirty = useCallback((value: boolean) => {
    dirtyRef.current = value
    setDirty(value)
  }, [])

  const accept = useCallback(
    (next: RemakeView, force = false) => {
      setRemake(next)
      // Polling never overwrites edits that are not saved yet.
      if (force || !dirtyRef.current) {
        setDraft(draftOf(next))
        if (force) markDirty(false)
      }
    },
    [markDirty]
  )

  // Follows the project: every 2.5 s while a step is queued or running.
  const working = remake?.tasks.some(busy) ?? false
  useEffect(() => {
    let stopped = false
    async function load() {
      const response = await fetch(`/api/remakes/${id}`).catch(() => null)
      if (stopped) return
      if (response?.status === 404) return setNotFound(true)
      if (!response?.ok) return
      const result = await response.json().catch(() => null)
      if (!stopped && result?.remake) accept(result.remake)
    }
    void load()
    const timer = setInterval(() => void load(), working ? 2500 : 15000)
    return () => {
      stopped = true
      clearInterval(timer)
    }
  }, [id, accept, working])

  function edit(change: (draft: Draft) => void) {
    setDraft((current) => {
      if (!current) return current
      const next = structuredClone(current)
      change(next)
      return next
    })
    markDirty(true)
  }

  async function save(): Promise<boolean> {
    if (!draft) return false
    setError(undefined)
    const response = await fetch(`/api/remakes/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(draft),
    }).catch(() => null)
    const result = await response?.json().catch(() => ({}))
    if (!response?.ok) {
      setError(result?.error ?? "Could not save.")
      return false
    }
    accept(result.remake, true)
    return true
  }

  async function act(body: Record<string, unknown>) {
    setError(undefined)
    if (dirty && !(await save())) return
    const response = await fetch(`/api/remakes/${id}/actions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).catch(() => null)
    const result = await response?.json().catch(() => ({}))
    if (!response?.ok) return setError(result?.error ?? "Could not start that step.")
    accept(result.remake, true)
  }

  if (notFound) {
    return (
      <p className="text-sm text-muted-foreground">
        This remake does not exist. <Link href="/remake" className="text-primary underline">All remakes</Link>
      </p>
    )
  }
  if (!remake || !draft) return <Spinner />

  const view = merged(remake, draft)
  const shotTask = (action: Task["action"], index?: number) =>
    remake.tasks.find((task) => busy(task) && task.action === action && (index === undefined || task.shot === undefined || task.shot === index))

  return (
    <>
      <header className="flex flex-col gap-3">
        <Link href="/remake" className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground">
          <ArrowLeftIcon className="size-3.5" /> All remakes
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <Input
            value={draft.title}
            onChange={(event) => edit((d) => void (d.title = event.target.value))}
            aria-label="Remake name"
            className="h-11 max-w-xl font-heading text-xl font-bold uppercase md:text-xl"
          />
          <Button onClick={() => void save()} disabled={!dirty} variant={dirty ? "default" : "secondary"} className="h-10 gap-2 px-4">
            <SaveIcon /> {dirty ? "Save changes" : "Saved"}
          </Button>
        </div>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <TaskList remake={remake} onCancel={(task) => void act({ action: "cancel", task })} />
      </header>

      <SourceSection remake={remake} onAction={act} onReplaced={(next) => accept(next, true)} setError={setError} />

      <Section n={2} title="Trim" done={Boolean(remake.trimmed)} disabled={!remake.source}>
        {remake.source && (
          <TrimEditor
            remake={remake}
            trim={draft.trim}
            onChange={(trim) => edit((d) => void (d.trim = trim))}
            onCut={() => void act({ action: "trim" })}
            running={Boolean(shotTask("trim"))}
          />
        )}
      </Section>

      <Section n={3} title="Analyze" done={Boolean(remake.analysis)} disabled={!remake.trimmed}>
        <AnalyzeSection remake={remake} onAnalyze={(options) => void act({ action: "analyze", ...options })} running={Boolean(shotTask("analyze"))} />
      </Section>

      <Section n={4} title="Cast" done={remake.consent && remake.characters.length > 0} disabled={!remake.analysis}>
        {remake.analysis && <CastSection id={id} remake={remake} draft={draft} edit={edit} setError={setError} />}
      </Section>

      <Section n={5} title="Keyframes" done={remake.shots.length > 0 && remake.shots.every((shot) => shot.keyframe)} disabled={!remake.analysis}>
        {remake.analysis && (
          <KeyframesSection
            id={id}
            view={view}
            motion={draft.engine === "motion"}
            onMakeAll={() => void act({ action: "keyframe" })}
            onReroll={(shot) => void act({ action: "keyframe", shot })}
            onKeep={(shot) => void act({ action: "keep-original", shot })}
            busyFor={(index) => Boolean(shotTask("keyframe", index))}
          />
        )}
      </Section>

      <Section n={6} title="Render" done={remake.shots.length > 0 && remake.shots.every((shot) => shot.render)} disabled={!remake.analysis}>
        {remake.analysis && (
          <RenderSection
            id={id}
            view={view}
            size={draft.size}
            onSize={(size) => edit((d) => void (d.size = size))}
            onEngine={(engine) =>
              edit((d) => {
                d.engine = engine
                // Wan2.2-Animate renders at the source size only.
                if (engine === "motion") d.size = "source"
              })
            }
            onRenderAll={() => void act({ action: "render" })}
            onReroll={(shot) => void act({ action: "render", shot })}
            busyFor={(index) => Boolean(shotTask("render", index))}
          />
        )}
      </Section>

      <Section n={7} title="Assemble" done={Boolean(remake.output)} disabled={!remake.shots.some((shot) => shot.render)}>
        <AssembleSection
          id={id}
          remake={remake}
          bars={draft.bars}
          onBars={(bars) => edit((d) => void (d.bars = bars))}
          onAssemble={() => void act({ action: "assemble" })}
          running={Boolean(shotTask("assemble"))}
        />
      </Section>
    </>
  )
}

// ------------------------------------------------------------------ parts

function Section({
  n,
  title,
  done,
  disabled,
  children,
}: {
  n: number
  title: string
  done?: boolean
  disabled?: boolean
  children: React.ReactNode
}) {
  return (
    <section className={cn("flex flex-col gap-4 rounded-[18px] border bg-panel p-4 sm:p-5", disabled && "opacity-60")}>
      <h2 className="flex items-center gap-2.5 font-heading text-lg/6 font-bold uppercase">
        <span className={cn("flex size-6 items-center justify-center rounded-full text-xs", done ? "bg-primary text-primary-foreground" : "bg-secondary")}>
          {done ? <CheckIcon className="size-3.5" /> : n}
        </span>
        {title}
      </h2>
      {children}
    </section>
  )
}

function fileUrl(id: string, file: string, version?: number) {
  return `/api/remakes/${id}/file/${file}${version ? `?v=${version}` : ""}`
}

function TaskList({ remake, onCancel }: { remake: RemakeView; onCancel: (task: string) => void }) {
  const active = remake.tasks.filter(busy)
  const last = [...remake.tasks].reverse().find((task) => !busy(task))
  const label = (task: Task) => `${task.action}${task.shot !== undefined ? ` shot ${task.shot + 1}` : ""}`
  if (!active.length && !last) return null
  return (
    <div className="flex flex-col gap-1.5 rounded-xl border bg-card px-3.5 py-2.5 text-xs/5">
      {active.map((task) => (
        <div key={task.id} className="flex items-center gap-2">
          {task.status === "running" ? <Spinner className="size-3.5" /> : <span className="size-1.5 rounded-full bg-faint" />}
          <span className="font-semibold capitalize">{label(task)}</span>
          <span className="truncate text-muted-foreground">
            {task.status === "running"
              ? (task.step ?? "working") + (task.cancelRequested ? " · stopping after this shot" : "")
              : remake.queueAhead > 0
                ? `queued (${remake.queueAhead} ahead)`
                : "queued"}
          </span>
          <Button variant="ghost" size="xs" className="ml-auto" onClick={() => onCancel(task.id)} disabled={task.cancelRequested}>
            <XIcon /> Stop
          </Button>
        </div>
      ))}
      {!active.length && last && (
        <p className={cn(last.status === "error" ? "text-destructive" : "text-muted-foreground")}>
          Last step: <span className="capitalize">{label(last)}</span> — {last.status}
          {last.error ? `: ${last.error}` : ""}
        </p>
      )}
    </div>
  )
}

function SourceSection({
  remake,
  onAction,
  onReplaced,
  setError,
}: {
  remake: RemakeView
  onAction: (body: Record<string, unknown>) => Promise<void>
  onReplaced: (remake: RemakeView) => void
  setError: (error?: string) => void
}) {
  const [mode, setMode] = useState<"upload" | "url" | "describe">("upload")
  const [url, setUrl] = useState("")
  const [query, setQuery] = useState("")
  const [uploading, setUploading] = useState(false)
  const [searching, setSearching] = useState(false)
  const [results, setResults] = useState<{ url: string; title: string; channel?: string; duration?: number; thumbnail?: string }[]>()
  const downloading = remake.tasks.some((task) => busy(task) && task.action === "download")

  async function upload(file: File | undefined) {
    if (!file) return
    setUploading(true)
    setError(undefined)
    try {
      const response = await fetch(`/api/remakes/${remake.id}/source`, {
        method: "POST",
        headers: { "Content-Type": file.type || "video/mp4", "X-File-Name": encodeURIComponent(file.name) },
        body: file,
      })
      const result = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(result.error ?? "The upload failed.")
      onReplaced(result.remake)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The upload failed.")
    } finally {
      setUploading(false)
    }
  }

  async function search() {
    setSearching(true)
    setError(undefined)
    try {
      const response = await fetch(`/api/remakes/search?q=${encodeURIComponent(query)}`)
      const result = await response.json()
      if (!response.ok) throw new Error(result.error ?? "Search failed.")
      setResults(result.items)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Search failed.")
    } finally {
      setSearching(false)
    }
  }

  return (
    <Section n={1} title="Source" done={Boolean(remake.source)}>
      {remake.source && (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
          <video src={fileUrl(remake.id, "source.mp4", remake.updatedAt)} controls preload="metadata" className="aspect-video w-full max-w-md rounded-lg bg-black" />
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs/5">
            <dt className="text-muted-foreground">From</dt>
            <dd className="break-all">{remake.source.kind === "url" ? remake.source.title || remake.source.url : remake.source.name}</dd>
            <dt className="text-muted-foreground">Length</dt>
            <dd>{seconds(remake.source.duration)}</dd>
            <dt className="text-muted-foreground">Picture</dt>
            <dd>
              {remake.source.width}x{remake.source.height}, {remake.source.fps.toFixed(3)} fps{remake.source.hasAudio ? ", sound" : ", no sound"}
            </dd>
          </dl>
        </div>
      )}
      <div className="flex gap-1.5">
        {(["upload", "url", "describe"] as const).map((option) => (
          <Button key={option} size="sm" variant={mode === option ? "default" : "secondary"} onClick={() => setMode(option)}>
            {{ upload: "Upload", url: "Paste a link", describe: "Describe it" }[option]}
          </Button>
        ))}
      </div>
      {mode === "upload" && (
        <label className="flex cursor-pointer items-center gap-2 text-sm">
          <input
            type="file"
            accept="video/mp4,video/quicktime,video/x-matroska,video/webm"
            disabled={uploading}
            onChange={(event) => {
              void upload(event.target.files?.[0])
              event.target.value = ""
            }}
            className="text-xs file:mr-2 file:rounded-md file:border-0 file:bg-secondary file:px-2.5 file:py-1.5 file:text-foreground"
          />
          {uploading && <Spinner />}
          <span className="text-xs text-muted-foreground">MP4, MOV, MKV or WebM, up to 100 MB</span>
        </label>
      )}
      {mode === "url" && (
        <form
          className="flex max-w-2xl gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            void onAction({ action: "download", url })
          }}
        >
          <Input value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://…" aria-label="Video link" />
          <Button type="submit" disabled={downloading || !url.trim()}>
            {downloading ? <Spinner /> : <DownloadIcon />} Download
          </Button>
        </form>
      )}
      {mode === "describe" && (
        <div className="flex flex-col gap-3">
          <form
            className="flex max-w-2xl gap-2"
            onSubmit={(event) => {
              event.preventDefault()
              void search()
            }}
          >
            <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Film name and the moment, e.g. “… doorstep scene”" aria-label="Describe the scene" />
            <Button type="submit" disabled={searching || query.trim().length < 3}>
              {searching ? <Spinner /> : null} Search
            </Button>
          </form>
          {results && (
            <ul className="grid gap-2 sm:grid-cols-2">
              {results.map((item) => (
                <li key={item.url} className="flex gap-2.5 rounded-lg border bg-card p-2">
                  {item.thumbnail && (
                    // Thumbnails come from the video site.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={item.thumbnail} alt="" className="aspect-video w-32 shrink-0 rounded-md object-cover" />
                  )}
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="line-clamp-2 text-xs font-semibold">{item.title}</span>
                    <span className="text-[11px] text-muted-foreground">
                      {item.channel}
                      {item.duration ? ` · ${Math.floor(item.duration / 60)}:${String(Math.round(item.duration % 60)).padStart(2, "0")}` : ""}
                    </span>
                    <Button size="xs" className="mt-auto self-start" disabled={downloading} onClick={() => void onAction({ action: "download", url: item.url })}>
                      <DownloadIcon /> Use this
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Section>
  )
}

function TrimEditor({
  remake,
  trim,
  onChange,
  onCut,
  running,
}: {
  remake: RemakeView
  trim: { start: number; end: number }
  onChange: (trim: { start: number; end: number }) => void
  onCut: () => void
  running: boolean
}) {
  const player = useRef<HTMLVideoElement>(null)
  const at = () => Math.round((player.current?.currentTime ?? 0) * 100) / 100
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-3 lg:flex-row">
        <video ref={player} src={fileUrl(remake.id, "source.mp4", remake.updatedAt)} controls preload="metadata" className="aspect-video w-full max-w-xl rounded-lg bg-black" />
        <div className="flex flex-col gap-2.5 text-sm">
          {(["start", "end"] as const).map((edge) => (
            <label key={edge} className="flex items-center gap-2">
              <span className="w-10 text-xs text-muted-foreground capitalize">{edge}</span>
              <Input
                type="number"
                step="0.01"
                min={0}
                value={trim[edge]}
                onChange={(event) => onChange({ ...trim, [edge]: Number(event.target.value) })}
                className="w-28"
              />
              <span className="text-xs text-muted-foreground">s</span>
              <Button size="xs" variant="secondary" onClick={() => onChange({ ...trim, [edge]: at() })}>
                Set to the player&apos;s time
              </Button>
            </label>
          ))}
          <p className="text-xs text-muted-foreground">Part to remake: {seconds(Math.max(0, trim.end - trim.start))}</p>
          <Button onClick={onCut} disabled={running} className="self-start">
            {running ? <Spinner /> : null} Cut this part
          </Button>
        </div>
      </div>
      {remake.trimmed && (
        <div className="flex flex-col gap-1.5">
          <p className="text-xs text-muted-foreground">
            Cut {seconds(remake.trimmed.start)} – {seconds(remake.trimmed.end)} ({seconds(remake.trimmed.duration)})
          </p>
          <video src={fileUrl(remake.id, "trim.mp4", remake.updatedAt)} controls preload="metadata" className="aspect-video w-full max-w-xl rounded-lg bg-black" />
        </div>
      )}
    </div>
  )
}

function AnalyzeSection({
  remake,
  onAnalyze,
  running,
}: {
  remake: RemakeView
  onAnalyze: (options: { threshold: number; transcript: boolean }) => void
  running: boolean
}) {
  const [threshold, setThreshold] = useState(remake.analysis?.threshold ?? 0.3)
  const [transcript, setTranscript] = useState(true)
  const analysis = remake.analysis
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <label className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">Cut threshold</span>
          <Input type="number" step="0.05" min={0.05} max={0.95} value={threshold} onChange={(event) => setThreshold(Number(event.target.value))} className="w-20" />
        </label>
        <label className="flex items-center gap-2 text-xs">
          <input type="checkbox" checked={transcript} onChange={(event) => setTranscript(event.target.checked)} />
          Transcript (whisper medium.en on the CPU, ~2.3 GB RAM; waits until 8 GB are free)
        </label>
        <Button onClick={() => onAnalyze({ threshold, transcript })} disabled={running || !remake.trimmed}>
          {running ? <Spinner /> : null} {analysis ? "Analyze again" : "Analyze"}
        </Button>
      </div>
      {analysis && (
        <>
          <p className="text-xs text-muted-foreground">
            {remake.shots.length} shots, {remake.lines.length} lines · picture {analysis.crop.w}x{analysis.crop.h}
            {analysis.crop.y || analysis.crop.x ? ` inside ${analysis.width}x${analysis.height} (black bars)` : ""} ·{" "}
            {analysis.fps.toFixed(3)} fps · cuts {analysis.timing.shotsSeconds ?? "?"} s
            {analysis.timing.transcriptSeconds ? `, transcript ${analysis.timing.transcriptSeconds} s (${analysis.speech?.model})` : ""}
          </p>
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
            {remake.shots.map((shot) => (
              <li key={shot.index} className="flex flex-col gap-1 text-[11px]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={fileUrl(remake.id, shot.image)} alt={`Shot ${shot.index + 1}`} className="w-full rounded-md bg-black object-contain" />
                <span>
                  <b>{shot.index + 1}</b> · {shot.start.toFixed(2)}–{shot.end.toFixed(2)} s
                  {shot.split && <Badge variant="outline" className="ml-1 h-4 text-[10px]">split</Badge>}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}

function CastSection({
  id,
  remake,
  draft,
  edit,
  setError,
}: {
  id: string
  remake: RemakeView
  draft: Draft
  edit: (change: (draft: Draft) => void) => void
  setError: (error?: string) => void
}) {
  async function addRef(characterIndex: number, file: File | undefined) {
    if (!file) return
    const body = new FormData()
    body.append("file", file)
    const response = await fetch(`/api/remakes/${id}/refs`, { method: "POST", body }).catch(() => null)
    const result = await response?.json().catch(() => ({}))
    if (!response?.ok) return setError(result?.error ?? "The upload failed.")
    edit((d) => void d.characters[characterIndex].refs.push(result.file))
  }

  const nameOf = (character: Character, index: number) => character.name || `Character ${index + 1}`

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3">
        <h3 className="text-sm font-semibold">Who changes</h3>
        {draft.characters.map((character, index) => (
          <div key={character.id} className="grid gap-2 rounded-xl border bg-card p-3 md:grid-cols-2">
            <label className="flex flex-col gap-1 text-xs">
              <span className="text-muted-foreground">In the original (who and where)</span>
              <Input value={character.original} placeholder="the man in the red checked shirt, back to camera" onChange={(event) => edit((d) => void (d.characters[index].original = event.target.value))} />
            </label>
            <label className="flex flex-col gap-1 text-xs">
              <span className="text-muted-foreground">Becomes (name)</span>
              <Input value={character.name} placeholder="Captain Fennick" onChange={(event) => edit((d) => void (d.characters[index].name = event.target.value))} />
            </label>
            <label className="flex flex-col gap-1 text-xs md:col-span-2">
              <span className="text-muted-foreground">Look: colours, build, clothes (describe it; a species name alone pulls the wrong colours)</span>
              <Textarea
                value={character.look}
                placeholder="a tall grey heron with a long yellow beak, a rumpled tan trench coat and a blue scarf"
                onChange={(event) => edit((d) => void (d.characters[index].look = event.target.value))}
                className="min-h-12"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs">
              <span className="text-muted-foreground">Voice / delivery</span>
              <Input value={character.voice} placeholder="a dry, sarcastic voice" onChange={(event) => edit((d) => void (d.characters[index].voice = event.target.value))} />
            </label>
            <div className="flex flex-col gap-1 text-xs">
              <span className="text-muted-foreground">Reference pictures (1–3; the first goes to the keyframe edit and is required for motion transfer)</span>
              <div className="flex flex-wrap items-center gap-2">
                {character.refs.map((ref, refIndex) => (
                  <span key={ref} className="relative">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={fileUrl(id, ref)} alt="" className="size-14 rounded-md object-cover" />
                    <button
                      type="button"
                      aria-label="Remove picture"
                      onClick={() => edit((d) => void d.characters[index].refs.splice(refIndex, 1))}
                      className="absolute -top-1.5 -right-1.5 rounded-full bg-background p-0.5"
                    >
                      <XIcon className="size-3" />
                    </button>
                  </span>
                ))}
                {character.refs.length < 3 && (
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    aria-label="Add a reference picture"
                    onChange={(event) => {
                      void addRef(index, event.target.files?.[0])
                      event.target.value = ""
                    }}
                    className="w-52 text-[11px] file:mr-2 file:rounded-md file:border-0 file:bg-secondary file:px-2 file:py-1 file:text-foreground"
                  />
                )}
              </div>
            </div>
            <Button
              variant="ghost"
              size="xs"
              className="justify-self-start text-destructive"
              onClick={() => edit((d) => void d.characters.splice(index, 1))}
            >
              <XIcon /> Remove {nameOf(character, index)}
            </Button>
          </div>
        ))}
        <Button
          variant="secondary"
          className="self-start"
          disabled={draft.characters.length >= 12}
          onClick={() =>
            edit((d) =>
              void d.characters.push({ id: crypto.randomUUID().slice(0, 8), original: "", name: "", look: "", voice: "", refs: [] })
            )
          }
        >
          <PlusIcon /> Add a character
        </Button>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <OptionSelect
          stacked
          label="Style"
          value={draft.style}
          onValueChange={(value) => edit((d) => void (d.style = value))}
          options={STYLES.map((style) => ({ value: style.id, label: style.name, description: style.description }))}
        />
        <OptionSelect
          stacked
          label="Genre"
          value={draft.genre}
          onValueChange={(value) => edit((d) => void (d.genre = value))}
          options={GENRES.map((genre) => ({ value: genre.id, label: genre.name, description: genre.description }))}
        />
        <label className="flex flex-col gap-1 text-xs">
          <span className="text-muted-foreground">The scene in one sentence (for every shot)</span>
          <Input value={draft.scene} placeholder="at the front door of a big house at night" onChange={(event) => edit((d) => void (d.scene = event.target.value))} />
        </label>
      </div>

      <div className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold">Who is in each shot</h3>
        <p className="text-xs text-muted-foreground">Only the characters ticked here are described to H3 for that shot; a character described but not in the frame gets invented.</p>
        <ul className="flex flex-col gap-2">
          {remake.shots.map((shot) => {
            const entry = draft.shots.find((s) => s.index === shot.index)!
            return (
              <li key={shot.index} className="flex flex-col gap-2 rounded-xl border bg-card p-2.5 sm:flex-row">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={fileUrl(id, shot.image)} alt={`Shot ${shot.index + 1}`} className="w-full rounded-md bg-black object-contain sm:w-44" />
                <div className="flex flex-1 flex-col gap-1.5">
                  <span className="text-xs font-semibold">
                    Shot {shot.index + 1} · {shot.start.toFixed(2)}–{shot.end.toFixed(2)} s
                  </span>
                  <div className="flex flex-wrap gap-3 text-xs">
                    {draft.characters.map((character, index) => (
                      <label key={character.id} className="flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={entry.characters.includes(character.id)}
                          onChange={(event) =>
                            edit((d) => {
                              const s = d.shots.find((candidate) => candidate.index === shot.index)!
                              s.characters = event.target.checked
                                ? [...s.characters, character.id]
                                : s.characters.filter((idValue) => idValue !== character.id)
                            })
                          }
                        />
                        {nameOf(character, index)}
                      </label>
                    ))}
                    {!draft.characters.length && <span className="text-muted-foreground">Add characters above first.</span>}
                  </div>
                  <Input
                    value={entry.description}
                    placeholder="What the camera sees: over-the-shoulder from behind X, Y on the left, static camera"
                    onChange={(event) => edit((d) => void (d.shots.find((s) => s.index === shot.index)!.description = event.target.value))}
                    className="text-xs"
                  />
                </div>
              </li>
            )
          })}
        </ul>
      </div>

      <div className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold">Who says each line</h3>
        {remake.lines.length === 0 ? (
          <p className="text-xs text-muted-foreground">No transcript (analyze with the transcript on).</p>
        ) : (
          <ul className="flex max-h-[28rem] flex-col gap-1 overflow-y-auto pr-1">
            {remake.lines.map((line) => {
              const entry = draft.lines.find((l) => l.id === line.id)!
              return (
                <li key={line.id} className="grid grid-cols-[4.5rem_10rem_1fr] items-center gap-2 text-xs">
                  <span className="text-muted-foreground tabular-nums">{line.start.toFixed(2)} s</span>
                  <select
                    value={entry.speaker ?? ""}
                    onChange={(event) => edit((d) => void (d.lines.find((l) => l.id === line.id)!.speaker = event.target.value || null))}
                    className="h-7 rounded-md border bg-card px-1.5 text-xs"
                    aria-label="Speaker"
                  >
                    <option value="">— nobody / off screen</option>
                    {draft.characters.map((character, index) => (
                      <option key={character.id} value={character.id}>
                        {nameOf(character, index)}
                      </option>
                    ))}
                  </select>
                  <Input value={entry.text} onChange={(event) => edit((d) => void (d.lines.find((l) => l.id === line.id)!.text = event.target.value))} className="h-7 text-xs" />
                </li>
              )
            })}
          </ul>
        )}
      </div>

      <label className="flex items-start gap-2 rounded-xl border border-primary/40 bg-card p-3 text-sm">
        <input type="checkbox" className="mt-1" checked={draft.consent} onChange={(event) => edit((d) => void (d.consent = event.target.checked))} />
        <span>
          The replacements are fictional or animated characters, or real people who agreed to appear.
          <span className="block text-xs text-muted-foreground">
            Required before keyframes. This tool restyles whole frames from a description and reference pictures; it does not paste a real person&apos;s face from a photo onto anyone.
          </span>
        </span>
      </label>
    </div>
  )
}

function KeyframesSection({
  id,
  view,
  motion,
  onMakeAll,
  onReroll,
  onKeep,
  busyFor,
}: {
  id: string
  view: RemakeView
  motion: boolean
  onMakeAll: () => void
  onReroll: (shot: number) => void
  onKeep: (shot: number) => void
  busyFor: (shot: number) => boolean
}) {
  const missing = view.shots.filter((shot) => !shot.keyframe).length
  return (
    <div className="flex flex-col gap-3">
      {motion && (
        <p className="rounded-lg border border-dashed px-3 py-2 text-xs text-muted-foreground">
          Motion transfer (chosen under Render) does not use keyframes: it draws each character from their reference
          picture over the actor. Keyframes are only needed for Re-animate.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={onMakeAll} disabled={!missing || busyFor(-1)}>
          Make {missing || "all"} keyframe{missing === 1 ? "" : "s"}
        </Button>
        <span className="text-xs text-muted-foreground">
          Qwen-Image-Edit-2511 (4 steps) on its own ComfyUI, started for this and stopped after; ~1.5 min per shot. Needs the
          consent box and is queued behind H3 jobs.
        </span>
      </div>
      <ul className="grid gap-3 md:grid-cols-2">
        {view.shots.map((shot) => (
          <li key={shot.index} className="flex flex-col gap-2 rounded-xl border bg-card p-2.5">
            <span className="text-xs font-semibold">Shot {shot.index + 1}</span>
            <div className="grid grid-cols-2 gap-1.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={fileUrl(id, shot.image)} alt="Original" className="w-full rounded-md bg-black object-contain" />
              {shot.keyframe ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={fileUrl(id, shot.keyframe.file)} alt="Keyframe" className="w-full rounded-md bg-black object-contain" />
              ) : (
                <div className="flex items-center justify-center rounded-md border border-dashed text-[11px] text-muted-foreground">
                  {busyFor(shot.index) ? <Spinner /> : "no keyframe yet"}
                </div>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              <Button size="xs" variant="secondary" onClick={() => onReroll(shot.index)} disabled={busyFor(shot.index)}>
                <RefreshCwIcon /> {shot.keyframe ? "Re-roll" : "Make"}
              </Button>
              <Button size="xs" variant="ghost" onClick={() => onKeep(shot.index)} disabled={busyFor(shot.index)}>
                Use the original frame
              </Button>
              {shot.keyframe && <span className="self-center text-[11px] text-faint">{shot.keyframe.source === "original" ? "original frame" : `seed ${shot.keyframe.seed}`}</span>}
            </div>
            <PromptPreview text={shot.keyframe?.source === "qwen" ? shot.keyframe.prompt : keyframePrompt(view, shot)} label={shot.keyframe?.source === "qwen" ? "Edit prompt used" : "Edit prompt"} />
          </li>
        ))}
      </ul>
    </div>
  )
}

function PromptPreview({ text, label }: { text: string; label: string }) {
  return (
    <details className="text-[11px]/4">
      <summary className="cursor-pointer text-muted-foreground select-none">{label}</summary>
      <pre className="mt-1 max-h-56 overflow-y-auto rounded-md bg-muted p-2 whitespace-pre-wrap">{text}</pre>
    </details>
  )
}

function RenderSection({
  id,
  view,
  size,
  onSize,
  onEngine,
  onRenderAll,
  onReroll,
  busyFor,
}: {
  id: string
  view: RemakeView
  size: RemakeView["size"]
  onSize: (size: RemakeView["size"]) => void
  onEngine: (engine: RemakeView["engine"]) => void
  onRenderAll: () => void
  onReroll: (shot: number) => void
  busyFor: (shot: number) => boolean
}) {
  const crop = view.analysis!.crop
  const source = matchSourceSize(crop)
  const hd = twoPassRemakeSizes(crop).full
  const motion = view.engine === "motion"
  const clipSeconds = view.shots.reduce((total, shot) => total + h3Length(shotFrames(shot)) / FPS, 0)
  // Measured on this PC: H3 1280x544 ~3-5 min per 5 s; 1080p two-pass ~27 min per 5 s.
  const minutes = Math.ceil((clipSeconds * (size === "1080p" ? 327 : 60)) / 60)
  const passes = view.shots.reduce((total, shot) => total + shotCast(view, shot).length, 0)
  const missing = view.shots.filter((shot) => !shot.render).length
  const installed = view.motion?.installed ?? false
  const engines = useMemo(
    () => [
      { value: "reanimate", label: "Re-animate (H3)", description: "New keyframe + the original sound as H3's audio guide; H3 invents the motion" },
      {
        value: "motion",
        label: "Motion transfer (Wan2.2-Animate)",
        description: installed
          ? "Follows the actors' movement: each replaced character copies the actor's body, face and timing; 16 fps"
          : `Follows the actors' movement; needs Wan2.2-Animate in the :8190 ComfyUI (missing ${view.motion?.missing.length ?? "?"} files)`,
        disabled: !installed,
      },
    ],
    [installed, view.motion?.missing.length]
  )
  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-3 md:grid-cols-3">
        <OptionSelect
          stacked
          label="Engine"
          value={view.engine}
          onValueChange={(value) => onEngine(value as RemakeView["engine"])}
          options={engines}
        />
        <OptionSelect
          stacked
          label="Size"
          value={size}
          onValueChange={(value) => onSize(value as RemakeView["size"])}
          options={[
            { value: "source", label: `Match source · ${source.width}x${source.height}`, description: "Short edge 544, H3 single pass" },
            {
              value: "1080p",
              label: `1080p (two-pass) · ${hd.width}x${hd.height}`,
              description: motion
                ? "Re-animate only"
                : view.upscaler
                  ? "Latent upscaler + refine, ~27 min per 5 s"
                  : "H3 latent upscaler not installed",
              disabled: motion || !view.upscaler,
            },
          ]}
        />
        <div className="flex flex-col gap-1">
          <Button onClick={onRenderAll} disabled={!missing || busyFor(-1)} className="h-14">
            Render {missing || "all"} shot{missing === 1 ? "" : "s"}
          </Button>
          <span className="text-[11px] text-muted-foreground">
            {motion
              ? `All shots: ${passes} Wan2.2-Animate ${passes === 1 ? "pass" : "passes"} (one per replaced character per shot); speed not measured on this PC yet`
              : `All shots: ${clipSeconds.toFixed(1)} s of H3 clips, about ${minutes} min of GPU time`}
          </span>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        {motion
          ? "Motion transfer: Wan2.2-Animate follows the person its detector ranks first in each frame and paints the character from their first reference picture over them; the background and everyone else stay as filmed. Shots with several replaced characters run one pass per character on the previous pass's output, and which person each pass picks is the detector's choice, so it suits shots where the replaced person is the main one. Shots with nobody ticked keep the original picture."
          : "Re-animate: H3 makes a new clip from each shot's keyframe with the original sound as its audio guide; the movement is H3's own."}
      </p>
      <ul className="grid gap-3 md:grid-cols-2">
        {view.shots.map((shot: Shot) => (
          <li key={shot.index} className="flex flex-col gap-2 rounded-xl border bg-card p-2.5">
            <span className="text-xs font-semibold">
              Shot {shot.index + 1} · {shot.seconds.toFixed(2)} s →{" "}
              {motion
                ? shotCast(view, shot).length
                  ? `Wan ${wanLength(Math.round(shot.seconds * WAN_FPS))} frames at ${WAN_FPS} fps × ${shotCast(view, shot).length}`
                  : "original kept"
                : `H3 ${h3Length(shotFrames(shot))} frames`}
            </span>
            {shot.render ? (
              <video src={fileUrl(id, shot.render.file)} controls preload="metadata" className="w-full rounded-md bg-black" />
            ) : (
              <div className="flex aspect-[2.4] items-center justify-center rounded-md border border-dashed text-[11px] text-muted-foreground">
                {busyFor(shot.index) || shot.pending ? <Spinner /> : shot.keyframe || motion ? "not rendered yet" : "needs a keyframe"}
              </div>
            )}
            <div className="flex flex-wrap items-center gap-1.5">
              <Button size="xs" variant="secondary" onClick={() => onReroll(shot.index)} disabled={(!motion && !shot.keyframe) || busyFor(shot.index)}>
                <RefreshCwIcon /> {shot.render ? "Re-roll (new seed)" : "Render"}
              </Button>
              {shot.render && (
                <span className="text-[11px] text-faint">
                  {{ wan: "Wan2.2-Animate", original: "original kept", h3: "H3", "h3-1080p": "H3 1080p", qwen: "" }[shot.render.source ?? "h3"]}{" "}
                  · seed {shot.render.seed} · {shot.render.width}x{shot.render.height}
                </span>
              )}
            </div>
            <PromptPreview
              text={
                shot.render?.prompt ??
                (motion
                  ? shotCast(view, shot)
                      .map(({ character }) => motionPrompt(view, shot, character))
                      .join("\n\n") || "(nobody to replace: the original picture is kept)"
                  : renderPrompt(view, shot))
              }
              label={shot.render ? "Prompt used" : motion ? "Wan2.2-Animate prompts (one per character)" : "H3 prompt"}
            />
          </li>
        ))}
      </ul>
    </div>
  )
}

function AssembleSection({
  id,
  remake,
  bars,
  onBars,
  onAssemble,
  running,
}: {
  id: string
  remake: RemakeView
  bars: boolean
  onBars: (bars: boolean) => void
  onAssemble: () => void
  running: boolean
}) {
  const output = remake.output
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-xs">
          <input type="checkbox" checked={bars} onChange={(event) => onBars(event.target.checked)} />
          Put the black bars back (original frame shape)
        </label>
        <Button onClick={onAssemble} disabled={running || !remake.shots.some((shot) => shot.render)}>
          {running ? <Spinner /> : null} Assemble
        </Button>
        <span className="text-xs text-muted-foreground">
          Each render is cut to its shot&apos;s exact frames, joined, cropped to the picture&apos;s shape, with the original sound.
        </span>
      </div>
      {output && (
        <div className="flex flex-col gap-3">
          <p className="text-xs text-muted-foreground">
            {output.width}x{output.height}, {seconds(output.seconds)}
            {output.missing.length ? ` · shots without a render (black): ${output.missing.join(", ")}` : ""}
          </p>
          <div className="grid gap-3 lg:grid-cols-2">
            {[
              { file: output.file, label: "Remake" },
              { file: output.side, label: "Side by side (original on top)" },
            ].map((item) => (
              <div key={item.file} className="flex flex-col gap-1.5">
                <span className="flex items-center gap-2 text-xs font-semibold">
                  {item.label}
                  <a href={`${fileUrl(id, item.file)}?download`} className="text-primary" aria-label={`Download ${item.label}`}>
                    <DownloadIcon className="size-3.5" />
                  </a>
                </span>
                <video src={fileUrl(id, item.file, output.at)} controls preload="metadata" className="w-full rounded-lg bg-black" />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

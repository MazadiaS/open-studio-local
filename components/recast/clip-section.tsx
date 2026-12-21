"use client"

import { useRef, useState } from "react"
import { ScissorsIcon, UploadIcon } from "lucide-react"

import { busy, fileUrl, Section, seconds, type Draft } from "@/components/recast/shared"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Slider } from "@/components/ui/slider"
import { Spinner } from "@/components/ui/spinner"
import { MAX_SECONDS, MIN_SECONDS, windowStarts, WORK_FPS } from "@/lib/recast/sizes"
import type { RecastView } from "@/lib/recast/types"
import { cn } from "@/lib/utils"

const ACCEPT = "video/mp4,video/quicktime,video/webm,video/x-matroska"
const TYPES: Record<string, string> = { mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm", mkv: "video/x-matroska" }

/** Step 1: the clip. Upload (raw body, with progress), trim to 4-30 s, prepare (16 fps, working size). */
export function ClipSection({
  recast,
  trim,
  onTrim,
  onPrepare,
  onUploaded,
  setError,
}: {
  recast: RecastView
  trim: Draft["trim"]
  onTrim: (trim: Draft["trim"]) => void
  onPrepare: () => void
  onUploaded: (recast: RecastView) => void
  setError: (error?: string) => void
}) {
  const [progress, setProgress] = useState<number>()
  const [dragging, setDragging] = useState(false)
  const player = useRef<HTMLVideoElement>(null)
  const source = recast.source
  const work = recast.work
  const preparing = recast.tasks.some((task) => busy(task) && task.action === "prepare")
  const anyBusy = recast.tasks.some(busy)
  const length = trim.end - trim.start
  const lengthOk = length >= MIN_SECONDS - 0.001 && length <= MAX_SECONDS + 0.001
  const stale = Boolean(work && (Math.abs(work.start - trim.start) > 0.001 || Math.abs(work.end - trim.end) > 0.001))

  function upload(file: File | undefined) {
    if (!file) return
    const extension = file.name.split(".").pop()?.toLowerCase() ?? ""
    const type = file.type || TYPES[extension] || ""
    if (!Object.values(TYPES).includes(type)) return setError("Use an MP4, MOV, WebM or MKV clip.")
    if (file.size > 300 * 1024 * 1024) return setError("Clips up to 300 MB.")
    setError(undefined)
    setProgress(0)
    // XMLHttpRequest for the upload progress (fetch has none).
    const request = new XMLHttpRequest()
    request.open("POST", `/api/recasts/${recast.id}/source`)
    request.setRequestHeader("Content-Type", type)
    request.setRequestHeader("X-File-Name", encodeURIComponent(file.name))
    request.upload.onprogress = (event) => event.lengthComputable && setProgress(event.loaded / event.total)
    request.onload = () => {
      setProgress(undefined)
      const result = (() => {
        try {
          return JSON.parse(request.responseText)
        } catch {
          return {}
        }
      })()
      if (request.status >= 200 && request.status < 300) onUploaded(result.recast)
      else setError(result.error ?? "The upload failed.")
    }
    request.onerror = () => {
      setProgress(undefined)
      setError("The upload failed.")
    }
    request.send(file)
  }

  const set = (start: number, end: number) => {
    const max = source?.duration ?? end
    onTrim({ start: Math.max(0, Math.round(start * 100) / 100), end: Math.min(max, Math.round(end * 100) / 100) })
  }

  return (
    <Section n={1} title="Clip" done={Boolean(work) && !stale}>
      <div
        onDragOver={(event) => {
          event.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault()
          setDragging(false)
          upload(event.dataTransfer.files?.[0])
        }}
        className={cn(
          "flex flex-wrap items-center gap-3 rounded-xl border border-dashed p-3 text-sm transition-colors",
          dragging && "border-primary bg-primary/5"
        )}
      >
        <label className={cn("inline-flex cursor-pointer items-center gap-2", (progress !== undefined || anyBusy) && "pointer-events-none opacity-50")}>
          <input
            type="file"
            accept={ACCEPT}
            className="sr-only"
            disabled={progress !== undefined || anyBusy}
            onChange={(event) => {
              upload(event.target.files?.[0])
              event.target.value = ""
            }}
          />
          <span className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-secondary px-3 text-xs font-semibold">
            <UploadIcon className="size-3.5" /> {source ? "Replace the clip" : "Upload a clip"}
          </span>
        </label>
        <span className="text-xs text-muted-foreground">
          or drop it here. MP4, MOV, WebM or MKV, up to 300 MB; you recast {MIN_SECONDS}-{MAX_SECONDS} s of it.
        </span>
        {progress !== undefined && (
          <span className="flex items-center gap-2 text-xs">
            <Spinner className="size-3.5" /> {Math.round(progress * 100)}%
          </span>
        )}
      </div>

      {source && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="flex flex-col gap-2">
            <video
              ref={player}
              src={fileUrl(recast.id, source.file, recast.updatedAt)}
              controls
              preload="metadata"
              className="aspect-video w-full rounded-lg bg-black"
            />
            <p className="text-xs text-muted-foreground">
              {source.name} · {seconds(source.duration)} · {source.width}x{source.height}, {source.fps.toFixed(2)} fps
              {source.hasAudio ? ", sound" : ", no sound"}
            </p>
          </div>

          <div className="flex flex-col gap-3">
            <Slider
              value={[trim.start, trim.end]}
              min={0}
              max={source.duration}
              step={0.1}
              minStepsBetweenValues={Math.round(MIN_SECONDS * 10)}
              onValueChange={(value) => {
                const [start, end] = value as number[]
                set(start, end)
              }}
              aria-label="Part to recast"
            />
            <div className="flex flex-wrap items-end gap-3 text-xs">
              <label className="flex flex-col gap-1">
                <span className="text-muted-foreground">Start (s)</span>
                <Input
                  type="number"
                  step={0.1}
                  min={0}
                  value={trim.start}
                  onChange={(event) => set(Number(event.target.value), trim.end)}
                  className="h-8 w-24"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-muted-foreground">End (s)</span>
                <Input
                  type="number"
                  step={0.1}
                  min={0}
                  value={trim.end}
                  onChange={(event) => set(trim.start, Number(event.target.value))}
                  className="h-8 w-24"
                />
              </label>
              <Button size="sm" variant="secondary" onClick={() => player.current && set(player.current.currentTime, trim.end)}>
                Start at playhead
              </Button>
              <Button size="sm" variant="secondary" onClick={() => player.current && set(trim.start, player.current.currentTime)}>
                End at playhead
              </Button>
            </div>
            <p className={cn("text-xs", lengthOk ? "text-muted-foreground" : "text-destructive")}>
              {seconds(length)} selected
              {lengthOk
                ? ` → ${Math.round(length * WORK_FPS)} frames at ${WORK_FPS} fps, ${windowStarts(Math.max(1, Math.round(length * WORK_FPS))).length} window(s) of 81 frames per pass.`
                : ` — it must be ${MIN_SECONDS}-${MAX_SECONDS} s.`}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Button onClick={onPrepare} disabled={!lengthOk || preparing || anyBusy} className="gap-2">
                {preparing ? <Spinner /> : <ScissorsIcon />} {work ? "Prepare again" : "Prepare"}
              </Button>
              <span className="text-xs text-muted-foreground">
                Cuts the part, converts it to 16 fps at the working size and keeps its sound. Tracked targets and the
                keyframe start over.
              </span>
            </div>
            {stale && <p className="text-xs text-amber-600 dark:text-amber-400">The trim changed: prepare again to use it.</p>}
          </div>
        </div>
      )}

      {work && (
        <div className="flex flex-col gap-2">
          <video
            src={fileUrl(recast.id, work.file, recast.updatedAt)}
            controls
            preload="metadata"
            className="w-full max-w-xl rounded-lg bg-black"
            style={{ aspectRatio: `${work.width} / ${work.height}` }}
          />
          <p className="text-xs text-muted-foreground">
            Prepared: {work.start.toFixed(2)}-{work.end.toFixed(2)} s · {work.width}x{work.height} · {work.frames} frames at{" "}
            {work.fps} fps ({seconds(work.seconds)}) · {windowStarts(work.frames).length} window(s) per pass
            {recast.audio ? " · sound kept" : " · no sound"}
          </p>
        </div>
      )}
    </Section>
  )
}

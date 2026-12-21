"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import Link from "next/link"
import { ArrowLeftIcon, SaveIcon, XIcon } from "lucide-react"

import { ClipSection } from "@/components/recast/clip-section"
import { OutputSection } from "@/components/recast/output-section"
import { RefsSection } from "@/components/recast/refs-section"
import { AutoTab, RestyleTab } from "@/components/recast/restyle-tab"
import { ResultsSection } from "@/components/recast/results-section"
import { busy, draftOf, Section, type Draft } from "@/components/recast/shared"
import { SwapTab } from "@/components/recast/swap-tab"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import type { Mode, RecastView, Task } from "@/lib/recast/types"
import { cn } from "@/lib/utils"

export function RecastEditor({ id }: { id: string }) {
  const [recast, setRecast] = useState<RecastView>()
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
    (next: RecastView, force = false) => {
      setRecast(next)
      // Polling never overwrites edits that are not saved yet.
      if (force || !dirtyRef.current) {
        setDraft(draftOf(next))
        if (force) markDirty(false)
      }
    },
    [markDirty]
  )

  // Follows the project: every 2.5 s while a task is queued or running, else every 15 s.
  const working = recast?.tasks.some(busy) ?? false
  useEffect(() => {
    let stopped = false
    async function load() {
      const response = await fetch(`/api/recasts/${id}`).catch(() => null)
      if (stopped) return
      if (response?.status === 404) return setNotFound(true)
      if (!response?.ok) return
      const result = await response.json().catch(() => null)
      if (!stopped && result?.recast) accept(result.recast)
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
    const response = await fetch(`/api/recasts/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(draft),
    }).catch(() => null)
    const result = await response?.json().catch(() => ({}))
    if (!response?.ok) {
      setError(result?.error ?? "Could not save.")
      return false
    }
    accept(result.recast, true)
    return true
  }

  async function act(body: Record<string, unknown>) {
    setError(undefined)
    if (dirty && !(await save())) return
    const response = await fetch(`/api/recasts/${id}/actions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).catch(() => null)
    const result = await response?.json().catch(() => ({}))
    if (!response?.ok) return setError(result?.error ?? "Could not start that.")
    accept(result.recast, true)
  }

  if (notFound) {
    return (
      <p className="text-sm text-muted-foreground">
        This recast does not exist.{" "}
        <Link href="/recast" className="text-primary underline">
          All recasts
        </Link>
      </p>
    )
  }
  if (!recast || !draft) return <Spinner />

  const missing = recast.missing.vace

  return (
    <>
      <header className="flex flex-col gap-3">
        <Link href="/recast" className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground">
          <ArrowLeftIcon className="size-3.5" /> All recasts
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <Input
            value={draft.title}
            onChange={(event) => edit((d) => void (d.title = event.target.value))}
            aria-label="Recast name"
            className="h-11 max-w-xl font-heading text-xl font-bold uppercase md:text-xl"
          />
          <Button onClick={() => void save()} disabled={!dirty} variant={dirty ? "default" : "secondary"} className="h-10 gap-2 px-4">
            <SaveIcon /> {dirty ? "Save changes" : "Saved"}
          </Button>
        </div>
        {missing.length > 0 && (
          <p className="text-xs text-amber-600 dark:text-amber-400">
            The second ComfyUI (:8190) is missing files Recast needs: {missing.join(", ")}.
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <TaskList recast={recast} onCancel={(task) => void act({ action: "cancel", task })} />
      </header>

      <ClipSection
        recast={recast}
        trim={draft.trim}
        onTrim={(trim) => edit((d) => void (d.trim = trim))}
        onPrepare={() => void act({ action: "prepare" })}
        onUploaded={(next) => accept(next, true)}
        setError={setError}
      />

      <RefsSection
        recast={recast}
        onChanged={(next) => accept(next)}
        onDeleted={(refId) =>
          // The server already dropped it from the saved project; drop it from unsaved edits too.
          dirtyRef.current &&
          edit((d) => {
            d.cast = d.cast.filter((ref) => ref !== refId)
            if (d.styleRef === refId) d.styleRef = undefined
            for (const target of d.targets) target.refIds = target.refIds.filter((ref) => ref !== refId)
          })
        }
        setError={setError}
      />

      <Section n={3} title="Mode" disabled={!recast.work}>
        <Tabs value={draft.mode} onValueChange={(mode) => edit((d) => void (d.mode = mode as Mode))}>
          <TabsList>
            <TabsTrigger value="restyle">Restyle</TabsTrigger>
            <TabsTrigger value="swap">Swap</TabsTrigger>
            <TabsTrigger value="auto">Auto</TabsTrigger>
          </TabsList>
          <TabsContent value="restyle" className="pt-3">
            <RestyleTab
              recast={recast}
              draft={draft}
              edit={edit}
              onKeyframe={() => void act({ action: "keyframe" })}
              onChanged={(next) => accept(next)}
              setError={setError}
            />
          </TabsContent>
          <TabsContent value="swap" className="pt-3">
            <SwapTab recast={recast} draft={draft} edit={edit} onTrack={(targetId) => void act({ action: "mask", targetId })} />
          </TabsContent>
          <TabsContent value="auto" className="pt-3">
            <AutoTab recast={recast} draft={draft} edit={edit} />
          </TabsContent>
        </Tabs>
      </Section>

      <OutputSection recast={recast} draft={draft} edit={edit} onGenerate={() => void act({ action: "generate", versions: draft.versions })} />

      <ResultsSection
        recast={recast}
        onCancel={(task) => void act({ action: "cancel", task })}
        onDelete={(run) => void act({ action: "delete-run", run })}
        onRetry={(run) => void act({ action: "retry-run", run })}
      />
    </>
  )
}

/** The queue panel: this project's queued and running tasks, or how the last one ended. */
function TaskList({ recast, onCancel }: { recast: RecastView; onCancel: (task: string) => void }) {
  const active = recast.tasks.filter(busy)
  const last = [...recast.tasks].reverse().find((task) => !busy(task))
  const label = (task: Task) => {
    if (task.action === "mask") return `Track ${recast.targets.find((target) => target.id === task.targetId)?.label || "target"}`
    if (task.action === "generate") {
      const run = recast.runs.find((candidate) => candidate.id === task.runId)
      return run ? `Generate (seed ${run.seed})` : "Generate"
    }
    return { prepare: "Prepare", keyframe: "Keyframe" }[task.action]
  }
  if (!active.length && !last) return null
  return (
    <div className="flex flex-col gap-1.5 rounded-xl border bg-card px-3.5 py-2.5 text-xs/5">
      {active.map((task) => (
        <div key={task.id} className="flex items-center gap-2">
          {task.status === "running" ? <Spinner className="size-3.5" /> : <span className="size-1.5 rounded-full bg-faint" />}
          <span className="font-semibold">{label(task)}</span>
          <span className="truncate text-muted-foreground">
            {task.status === "running"
              ? (task.step ?? "working") + (task.cancelRequested ? " · stopping" : "")
              : recast.queueAhead > 0
                ? `queued (${recast.queueAhead} ahead)`
                : "queued"}
          </span>
          <Button variant="ghost" size="xs" className="ml-auto" onClick={() => onCancel(task.id)} disabled={task.cancelRequested}>
            <XIcon /> Stop
          </Button>
        </div>
      ))}
      {!active.length && last && (
        <p className={cn(last.status === "error" ? "text-destructive" : "text-muted-foreground")}>
          Last task: {label(last)} — {last.status}
          {last.error ? `: ${last.error}` : ""}
        </p>
      )}
    </div>
  )
}

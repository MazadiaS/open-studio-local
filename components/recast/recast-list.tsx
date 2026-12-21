"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { PlusIcon, WandSparklesIcon } from "lucide-react"

import { fileUrl } from "@/components/recast/shared"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import type { RecastSummary } from "@/lib/recast/types"

const MODE_LABELS = { restyle: "Restyle", swap: "Swap", auto: "Auto" } as const

/** The recasts on this PC, and a form that starts a new one. */
export function RecastList() {
  const router = useRouter()
  const [recasts, setRecasts] = useState<RecastSummary[]>()
  const [title, setTitle] = useState("")
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState<string>()

  useEffect(() => {
    void fetch("/api/recasts")
      .then((response) => response.json())
      .then((result: { recasts: RecastSummary[] }) => setRecasts(result.recasts))
      .catch(() => setRecasts([]))
  }, [])

  async function create() {
    setCreating(true)
    setError(undefined)
    try {
      const response = await fetch("/api/recasts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error ?? "Could not create it.")
      router.push(`/recast/${result.recast.id}`)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create it.")
      setCreating(false)
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <form
        className="flex max-w-xl gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          void create()
        }}
      >
        <Input
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="Name it, e.g. “Dance in a clay bazaar”"
          aria-label="Recast name"
          className="h-10"
        />
        <Button type="submit" disabled={creating} className="h-10 gap-2 px-4 font-semibold">
          {creating ? <Spinner /> : <PlusIcon />}
          New recast
        </Button>
      </form>
      {error && <p className="text-sm text-destructive">{error}</p>}

      {recasts === undefined ? (
        <Spinner />
      ) : recasts.length === 0 ? (
        <p className="text-sm text-muted-foreground">No recasts yet.</p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {recasts.map((recast) => (
            <li key={recast.id}>
              <Link
                href={`/recast/${recast.id}`}
                className="flex h-full flex-col gap-3 rounded-[18px] border bg-panel p-2.5 outline-none transition-colors hover:bg-card focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <div className="flex aspect-video items-center justify-center overflow-clip rounded-xl bg-black">
                  {recast.thumbnail ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={fileUrl(recast.id, recast.thumbnail)} alt="" className="size-full object-cover" />
                  ) : (
                    <WandSparklesIcon className="size-8 text-faint" />
                  )}
                </div>
                <div className="flex flex-col gap-1.5 px-1">
                  <span className="truncate text-sm font-semibold">{recast.title}</span>
                  <span className="flex flex-wrap gap-1.5">
                    <Badge variant="secondary">{MODE_LABELS[recast.mode]}</Badge>
                    {recast.runs > 0 && <Badge variant="outline">{recast.done}/{recast.runs} done</Badge>}
                    {recast.busy && <Badge>working</Badge>}
                  </span>
                  <span className="text-xs text-faint">
                    {new Date(recast.createdAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}
                  </span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

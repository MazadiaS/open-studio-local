"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { FilmIcon, PlusIcon } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import type { RemakeSummary } from "@/lib/remake/types"

/** The remakes on this PC, and a form that starts a new one. */
export function RemakeList() {
  const router = useRouter()
  const [remakes, setRemakes] = useState<RemakeSummary[]>()
  const [title, setTitle] = useState("")
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState<string>()

  useEffect(() => {
    void fetch("/api/remakes")
      .then((response) => response.json())
      .then((result: { remakes: RemakeSummary[] }) => setRemakes(result.remakes))
      .catch(() => setRemakes([]))
  }, [])

  async function create() {
    setCreating(true)
    setError(undefined)
    try {
      const response = await fetch("/api/remakes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error ?? "Could not create it.")
      router.push(`/remake/${result.remake.id}`)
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
          placeholder="Name the remake, e.g. “Doorstep scene, animal version”"
          aria-label="Remake name"
          className="h-10"
        />
        <Button type="submit" disabled={creating} className="h-10 gap-2 px-4 font-semibold">
          {creating ? <Spinner /> : <PlusIcon />}
          New remake
        </Button>
      </form>
      {error && <p className="text-sm text-destructive">{error}</p>}

      {remakes === undefined ? (
        <Spinner />
      ) : remakes.length === 0 ? (
        <p className="text-sm text-muted-foreground">No remakes yet.</p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {remakes.map((remake) => (
            <li key={remake.id}>
              <Link
                href={`/remake/${remake.id}`}
                className="flex h-full flex-col gap-3 rounded-[18px] border bg-panel p-2.5 outline-none transition-colors hover:bg-card focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <div className="flex aspect-video items-center justify-center overflow-clip rounded-xl bg-black">
                  {remake.thumbnail ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={`/api/remakes/${remake.id}/file/${remake.thumbnail}`}
                      alt=""
                      className="size-full object-cover"
                    />
                  ) : (
                    <FilmIcon className="size-8 text-faint" />
                  )}
                </div>
                <div className="flex flex-col gap-1.5 px-1">
                  <span className="truncate text-sm font-semibold">{remake.title}</span>
                  <span className="flex flex-wrap gap-1.5">
                    <Badge variant="secondary">{remake.shots} shots</Badge>
                    {remake.busy && <Badge>working</Badge>}
                    {remake.done && <Badge variant="outline">assembled</Badge>}
                  </span>
                  <span className="text-xs text-faint">
                    {new Date(remake.createdAt).toLocaleString(undefined, {
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}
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

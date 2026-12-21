"use client"

import { useState } from "react"
import { ImagePlusIcon, Trash2Icon } from "lucide-react"

import { fileUrl, Section } from "@/components/recast/shared"
import { OptionSelect } from "@/components/studio/option-select"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { REF_KINDS, type RecastView, type RefKind } from "@/lib/recast/types"
import { cn } from "@/lib/utils"

export const KIND_LABELS: Record<RefKind, string> = {
  character: "Character",
  outfit: "Outfit",
  object: "Object",
  location: "Location",
  style: "Style",
}
const KIND_OPTIONS = REF_KINDS.map((kind) => ({ value: kind, label: KIND_LABELS[kind] }))
const MAX_REFS = 30

/** Step 2: the project's reference pictures, each with a kind and a name. */
export function RefsSection({
  recast,
  onChanged,
  onDeleted,
  setError,
}: {
  recast: RecastView
  onChanged: (recast: RecastView) => void
  onDeleted: (refId: string) => void
  setError: (error?: string) => void
}) {
  const [kind, setKind] = useState<RefKind>("character")
  const [uploading, setUploading] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [names, setNames] = useState<Record<string, string>>({})

  async function call(input: string, init: RequestInit) {
    setError(undefined)
    const response = await fetch(input, init).catch(() => null)
    const result = await response?.json().catch(() => ({}))
    if (!response?.ok) {
      setError(result?.error ?? "That did not work.")
      return undefined
    }
    onChanged(result.recast)
    return result
  }

  async function upload(files: FileList | File[] | null | undefined) {
    const list = [...(files ?? [])].filter((file) => /^image\/(png|jpeg|webp)$/.test(file.type))
    if (!list.length) return setError("Use PNG, JPEG or WebP pictures.")
    setUploading(true)
    const form = new FormData()
    for (const file of list) form.append("file", file)
    form.append("kind", kind)
    await call(`/api/recasts/${recast.id}/refs`, { method: "POST", body: form })
    setUploading(false)
  }

  const patch = (ref: string, change: { kind?: RefKind; name?: string }) =>
    call(`/api/recasts/${recast.id}/refs`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ref, ...change }),
    })

  async function remove(ref: string) {
    if (await call(`/api/recasts/${recast.id}/refs?ref=${encodeURIComponent(ref)}`, { method: "DELETE" })) onDeleted(ref)
  }

  return (
    <Section n={2} title="References" done={recast.refs.length > 0} aside={`${recast.refs.length} / ${MAX_REFS}`}>
      <div
        onDragOver={(event) => {
          event.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault()
          setDragging(false)
          void upload(event.dataTransfer.files)
        }}
        className={cn(
          "flex flex-wrap items-center gap-3 rounded-xl border border-dashed p-3 text-sm transition-colors",
          dragging && "border-primary bg-primary/5"
        )}
      >
        <OptionSelect label="Kind of the new pictures" value={kind} options={KIND_OPTIONS} onValueChange={setKind} className="w-36" />
        <label className={cn("inline-flex cursor-pointer items-center gap-2", uploading && "pointer-events-none opacity-50")}>
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            multiple
            className="sr-only"
            disabled={uploading || recast.refs.length >= MAX_REFS}
            onChange={(event) => {
              void upload(event.target.files)
              event.target.value = ""
            }}
          />
          <span className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-secondary px-3 text-xs font-semibold">
            {uploading ? <Spinner className="size-3.5" /> : <ImagePlusIcon className="size-3.5" />} Add pictures
          </span>
        </label>
        <span className="text-xs text-muted-foreground">
          or drop them here. Characters, outfits, objects, locations and styles; PNG, JPEG or WebP up to 20 MB each.
        </span>
      </div>

      {recast.refs.length > 0 && (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
          {recast.refs.map((ref) => (
            <li key={ref.id} className="flex flex-col gap-1.5 rounded-xl border bg-card p-1.5">
              <div className="relative aspect-square overflow-clip rounded-lg bg-muted">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={fileUrl(recast.id, ref.file)} alt={ref.name} className="size-full object-contain" />
                <button
                  type="button"
                  onClick={() => void remove(ref.id)}
                  aria-label={`Delete ${ref.name}`}
                  className="absolute top-1 right-1 rounded-md bg-background/80 p-1 text-muted-foreground hover:text-destructive"
                >
                  <Trash2Icon className="size-3.5" />
                </button>
              </div>
              <Input
                value={names[ref.id] ?? ref.name}
                onChange={(event) => setNames((current) => ({ ...current, [ref.id]: event.target.value }))}
                onBlur={() => {
                  const name = names[ref.id]
                  if (name !== undefined && name !== ref.name) void patch(ref.id, { name })
                }}
                aria-label="Name"
                className="h-7 text-xs"
              />
              <OptionSelect
                label="Kind"
                value={ref.kind}
                options={KIND_OPTIONS}
                onValueChange={(next) => void patch(ref.id, { kind: next })}
                className="h-7 text-xs data-[size=default]:h-7"
              />
            </li>
          ))}
        </ul>
      )}
    </Section>
  )
}

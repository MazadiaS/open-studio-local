"use client"

import { useId, useState } from "react"
import { useAuth, useClerk } from "@/lib/local-auth"
import { PlusIcon, XIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { uploadFile, type Upload } from "@/lib/upload"
import { cn } from "@/lib/utils"

const IMAGE_TYPES = "image/jpeg,image/png,image/webp"
const VIDEO_TYPES = "video/mp4,video/quicktime"

type UploadSlotProps = {
  kind: "image" | "video"
  label: string
  value: Upload | null
  onChange: (upload: Upload | null) => void
  /** Returns why a clip of this length is refused, or null to accept it. */
  check?: (duration: number | undefined) => string | null
  /** Told when an upload starts and when it ends, so a form can wait for it. */
  onUploadingChange?: (uploading: boolean) => void
  optional?: boolean
  disabled?: boolean
  className?: string
}

/** A slot that holds one uploaded reference, with a preview once it is filled. */
export function UploadSlot({
  kind,
  label,
  value,
  onChange,
  check,
  onUploadingChange,
  optional = false,
  disabled = false,
  className,
}: UploadSlotProps) {
  const id = useId()
  const clerk = useClerk()
  const { isSignedIn } = useAuth()
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function pick(file: File | undefined) {
    if (!file) return
    setUploading(true)
    onUploadingChange?.(true)
    setError(null)
    try {
      onChange(await uploadFile(file, check))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The upload failed.")
    } finally {
      setUploading(false)
      onUploadingChange?.(false)
    }
  }

  if (value) {
    return (
      <div
        className={cn(
          "relative flex items-end overflow-clip rounded-lg bg-black p-2",
          className
        )}
      >
        {kind === "video" ? (
          <video
            src={value.previewUrl}
            muted
            playsInline
            className="absolute inset-0 size-full object-cover"
          />
        ) : (
          // A local preview of the member's own file; nothing to optimize.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={value.previewUrl}
            alt=""
            className="absolute inset-0 size-full object-cover"
          />
        )}
        <span className="relative truncate rounded-[5px] bg-background/70 px-1.5 text-[11px]/5 font-semibold">
          {value.duration
            ? `${value.name} · ${Math.round(value.duration)}s`
            : label}
        </span>
        <Button
          variant="secondary"
          size="icon-xs"
          aria-label={`Remove ${label.toLowerCase()}`}
          onClick={() => onChange(null)}
          className="absolute top-1.5 right-1.5 bg-background/70"
        >
          <XIcon />
        </Button>
      </div>
    )
  }

  return (
    <label
      htmlFor={id}
      // Uploads belong to an organization, so visitors sign in first.
      onClick={(event) => {
        if (!isSignedIn) {
          event.preventDefault()
          clerk.openSignIn()
        }
      }}
      className={cn(
        "relative flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-input bg-muted px-2 text-center text-xs font-medium text-subtle transition-colors hover:bg-secondary has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
        disabled && "pointer-events-none opacity-50",
        className
      )}
    >
      <input
        id={id}
        type="file"
        accept={kind === "video" ? VIDEO_TYPES : IMAGE_TYPES}
        disabled={disabled || uploading}
        className="sr-only"
        onChange={(event) => {
          void pick(event.target.files?.[0])
          event.target.value = ""
        }}
      />
      {optional && (
        <span className="absolute top-1.5 right-2 text-[10px]/3 text-faint">
          Optional
        </span>
      )}
      <span className="flex size-8 items-center justify-center rounded-[9px] bg-raised text-soft">
        {uploading ? <Spinner /> : <PlusIcon aria-hidden="true" className="size-4" />}
      </span>
      {error ? <span className="text-destructive">{error}</span> : label}
    </label>
  )
}

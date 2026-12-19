"use client"

import { useEffect, useState } from "react"
import { CpuIcon } from "lucide-react"

import { buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"

type GpuStatus = {
  online: boolean
  running: number
  pending: number
  ours: number
}

/**
 * Local edition of the credits pill: where the GPU stands. ComfyUI is shared
 * with other projects, so "busy" may be someone else's job.
 */
export function CreditsPill() {
  const [status, setStatus] = useState<GpuStatus | null>(null)

  useEffect(() => {
    let stopped = false
    async function load() {
      try {
        const response = await fetch("/api/gpu")
        if (!stopped && response.ok) setStatus(await response.json())
      } catch {
        // Offline; keep what is shown.
      }
    }
    void load()
    const timer = setInterval(load, 10_000)
    return () => {
      stopped = true
      clearInterval(timer)
    }
  }, [])

  const label = !status
    ? "GPU"
    : !status.online
      ? "ComfyUI offline"
      : status.running + status.pending === 0
        ? "GPU idle"
        : `GPU busy · ${status.running + status.pending} queued`

  return (
    <span
      title="RTX 3060 through the shared ComfyUI on this PC"
      className={cn(
        buttonVariants({ variant: "secondary", size: "lg" }),
        "pointer-events-none gap-1.75 px-3 text-[13px] font-semibold"
      )}
    >
      <CpuIcon
        data-icon="inline-start"
        className={cn(status?.online === false ? "text-destructive" : "text-primary")}
      />
      {label}
      <span className="font-medium text-muted-foreground max-lg:hidden">local</span>
    </span>
  )
}

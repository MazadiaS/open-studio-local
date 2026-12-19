"use client"

import { useState } from "react"
import { ClockIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { formatCredits, UNTIMED_RESOLUTIONS } from "@/lib/catalog"
import { creditCost, type GenerationSettings } from "@/lib/generation"
import { StartError, startJob } from "@/lib/jobs"
import { useAuth, useClerk } from "@/lib/local-auth"
import { cn } from "@/lib/utils"

type GenerateButtonProps = {
  /** The request as it stands, or null while it is incomplete. */
  settings: GenerationSettings | null
  /** Cost to show while `settings` is still incomplete. */
  estimate?: number
  /** The size picked has not been timed on this PC (1080p): show a budget. */
  untimed?: boolean
  onStarted?: () => void
  /** Puts the cost on its own line, for the tall button in the image bar. */
  tall?: boolean
  /** One row with no balance under it, for a button that sits in a toolbar. */
  inline?: boolean
  className?: string
}

/**
 * Starts a generation and shows roughly how long it will hold the GPU.
 * Local edition: no sign-in and no credits.
 */
export function GenerateButton({
  settings,
  estimate,
  untimed: untimedSize = false,
  onStarted,
  tall = false,
  inline = false,
  className,
}: GenerateButtonProps) {
  const clerk = useClerk()
  const { isLoaded, isSignedIn } = useAuth()
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState<StartError | null>(null)

  const cost = settings ? creditCost(settings) : estimate
  // 1080p has not been timed on this PC: its figure is the 2-hour budget.
  const untimed = settings
    ? "resolution" in settings && UNTIMED_RESOLUTIONS.includes(settings.resolution)
    : untimedSize

  async function generate() {
    if (!settings) return
    if (!isSignedIn) {
      clerk.openSignIn()
      return
    }

    setStarting(true)
    setError(null)
    try {
      await startJob(settings)
      onStarted?.()
    } catch (cause) {
      // A StartError is the server saying no; anything else is a bug.
      if (!(cause instanceof StartError)) console.error(cause)
      setError(
        cause instanceof StartError
          ? cause
          : new StartError("Could not start the generation.")
      )
    } finally {
      setStarting(false)
    }
  }

  return (
    <div className={cn("flex shrink-0 flex-col gap-2", tall && "sm:w-37.5", className)}>
      <Button
        onClick={generate}
        // Until Clerk loads there is no telling whether to sign in or generate.
        disabled={!isLoaded || starting || !settings}
        className={cn(
          "mb-0.75 shrink-0 text-[15px] font-semibold shadow-[0_3px_0_var(--color-primary-shadow)]",
          tall
            ? "rounded-[14px] max-sm:h-12 max-sm:gap-2.5 sm:h-auto sm:flex-1 sm:flex-col sm:gap-1"
            : cn("h-12 gap-2.5 rounded-[12px]", inline && "h-10.5 px-5.5")
        )}
      >
        {starting ? (
          <>
            <Spinner data-icon="inline-start" />
            Starting
          </>
        ) : (
          "Generate"
        )}
        {cost !== undefined && (
          <span className={cn("flex items-center gap-1", tall && "text-[13px]")}>
            <ClockIcon data-icon="inline-start" />
            {untimed ? `up to ${cost} min` : formatCredits(cost)}
          </span>
        )}
      </Button>

      {error ? (
        <p role="alert" className="text-xs/4.5 text-destructive">
          {error.message}
        </p>
      ) : (
        !tall &&
        !inline && (
          <p className="text-center text-xs/4.5 text-muted-foreground">
            {untimed
              ? "Not timed on this PC yet: budget up to 2 h"
              : "Estimated GPU time on this PC"}
          </p>
        )
      )}
    </div>
  )
}

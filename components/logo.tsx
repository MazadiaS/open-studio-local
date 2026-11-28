import { cn } from "@/lib/utils"

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("flex items-center gap-2.5", className)}>
      <span className="flex size-7.5 shrink-0 items-center justify-center rounded-md bg-foreground">
        <svg
          viewBox="0 0 18 18"
          aria-hidden="true"
          className="size-4.5 text-background"
        >
          <circle
            cx="9"
            cy="9"
            r="6"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
          />
          <circle cx="9" cy="9" r="1.8" fill="currentColor" />
        </svg>
      </span>
      <span className="font-heading text-base/5 font-bold tracking-[-0.01em]">
        OpenStudio
      </span>
    </span>
  )
}

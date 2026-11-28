import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"

type GenerationMetaProps = {
  model: string
  /** Resolution, duration and aspect ratio, shown as tags. */
  specs: string[]
  timestamp: string
  /** Shown above the model name, for example a status. */
  status?: React.ReactNode
  className?: string
}

/** The details column beside each item in the history feed. */
export function GenerationMeta({
  model,
  specs,
  timestamp,
  status,
  className,
}: GenerationMetaProps) {
  return (
    <div className={cn("flex w-37.5 shrink-0 flex-col gap-2.5 py-1.5", className)}>
      <div className="flex flex-col gap-2.5">
        {status}
        <p className="text-[13px]/4 font-semibold">{model}</p>
        <ul className="flex flex-wrap gap-1.5">
          {specs.map((spec) => (
            <li key={spec}>
              <Badge
                variant="secondary"
                className="h-6 rounded-sm bg-muted px-2 text-[11px] text-soft"
              >
                {spec}
              </Badge>
            </li>
          ))}
        </ul>
      </div>
      <p className="text-xs/4 text-faint">{timestamp}</p>
    </div>
  )
}

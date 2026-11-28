import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"

export function NewBadge({ className }: { className?: string }) {
  return (
    <Badge
      className={cn(
        "h-4.5 rounded-[5px] px-1.5 text-[10px]/3 font-bold tracking-[0.02em]",
        className
      )}
    >
      NEW
    </Badge>
  )
}

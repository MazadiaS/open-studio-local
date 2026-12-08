import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"

/** How a setting looks as a pill in a composer's bottom row. */
export const pillSelectClass =
  "w-auto gap-2 rounded-[9px] border-transparent text-xs data-[size=default]:h-8 dark:bg-secondary"

/** A pill in the composer that is not a select. */
export const pillClass =
  "flex h-8 items-center gap-1.5 rounded-[9px] bg-secondary px-2.5 text-xs font-semibold"

/** The prompt bar a studio is driven from: the prompt, its settings, Generate. */
export function Composer({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "relative mx-auto flex w-full max-w-230 gap-3 rounded-[20px] border border-white/10 bg-card p-3 shadow-[0_20px_60px_rgb(0_0_0/60%)] max-sm:flex-col sm:gap-3.5 sm:p-3.5",
        className
      )}
      {...props}
    />
  )
}

/** The borderless prompt field inside a composer. */
export function ComposerPrompt({
  className,
  ...props
}: React.ComponentProps<typeof Textarea>) {
  return (
    <Textarea
      className={cn(
        "max-h-32 min-h-16 flex-1 resize-none border-0 bg-transparent px-0 py-1 text-sm/5.25 shadow-none placeholder:text-faint focus-visible:ring-0 md:text-sm/5.25 dark:bg-transparent",
        className
      )}
      {...props}
    />
  )
}

import { ScrollArea } from "@/components/ui/scroll-area"
import { cn } from "@/lib/utils"

/**
 * The frame every studio shares: a control rail beside the main panel from
 * `lg` up, and one centred column that scrolls as a page below it.
 *
 * A screen that renders `<MobilePane />` takes the whole frame below `lg` and
 * hides the rail, so History and the preset picker are not pushed under the
 * form. In the stacked column nothing scrolls on its own, so nested scroll
 * areas are sized by their content.
 */
export function StudioLayout({ children }: { children: React.ReactNode }) {
  return (
    <ScrollArea className="min-h-0 flex-1">
      <div className="group/studio mx-auto flex w-full max-w-page flex-col gap-3 px-4 pt-1 pb-4 has-[[data-mobile-pane]]:h-full lg:h-full lg:flex-row max-lg:not-has-[[data-mobile-pane]]:[&_[data-slot=scroll-area]]:flex-none">
        {children}
      </div>
    </ScrollArea>
  )
}

/** The form column of a studio. */
export function Rail({ className, ...props }: React.ComponentProps<"aside">) {
  return (
    <ScrollArea className="shrink-0 max-lg:mx-auto max-lg:w-full max-lg:max-w-2xl max-lg:group-has-[[data-mobile-pane]]/studio:hidden lg:w-83">
      <aside className={cn("flex flex-col gap-2.5 pb-1 lg:pr-3", className)} {...props} />
    </ScrollArea>
  )
}

/** Marks a screen that fills the studio frame on small viewports. */
export function MobilePane() {
  return <span data-mobile-pane hidden />
}

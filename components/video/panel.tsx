import { BookOpenIcon, FolderIcon, PlusIcon } from "lucide-react"

import { NavLink } from "@/components/nav-link"
import { buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"

/** The main panel beside the control rail on every studio screen. */
export function Panel({ className, ...props }: React.ComponentProps<"section">) {
  return (
    <section
      className={cn(
        "flex min-w-0 flex-1 flex-col overflow-clip rounded-[16px] border bg-panel",
        // Stacked under the rail it is as tall as its content; as a mobile
        // pane it fills the frame.
        "max-lg:mx-auto max-lg:min-h-80 max-lg:w-full max-lg:max-w-2xl max-lg:flex-none max-lg:group-has-[[data-mobile-pane]]/studio:min-h-0 max-lg:group-has-[[data-mobile-pane]]/studio:flex-1",
        className
      )}
      {...props}
    />
  )
}

/** The toolbar row at the top of the main panel. */
export function PanelHeader({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "flex h-14 shrink-0 items-center justify-between gap-4 px-4",
        className
      )}
      {...props}
    />
  )
}

const panelTabClass = cn(
  buttonVariants({ variant: "ghost" }),
  "gap-2 rounded-md px-3 text-[13px] text-muted-foreground data-active:bg-secondary data-active:font-semibold data-active:text-foreground"
)

/** Switches the main panel between the history feed and the intro. */
export function PanelTabs() {
  return (
    <nav aria-label="Video views" className="flex gap-1">
      <NavLink href="/video/history" className={panelTabClass}>
        <FolderIcon data-icon="inline-start" />
        History
      </NavLink>
      {/* Below `lg` this tab leads back to the form, which sits above it. */}
      <NavLink
        href="/video"
        exact
        className={cn(panelTabClass, "max-lg:order-first max-lg:data-active:hidden")}
      >
        <BookOpenIcon data-icon="inline-start" className="max-lg:hidden" />
        <PlusIcon data-icon="inline-start" className="lg:hidden" />
        <span className="max-lg:hidden">How it works</span>
        <span className="lg:hidden">Create</span>
      </NavLink>
    </nav>
  )
}

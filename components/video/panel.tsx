import { BookOpenIcon, FolderIcon } from "lucide-react"

import { NavLink } from "@/components/nav-link"
import { buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"

/** The main panel beside the control rail on every studio screen. */
export function Panel({ className, ...props }: React.ComponentProps<"section">) {
  return (
    <section
      className={cn(
        "flex min-w-0 flex-1 flex-col overflow-clip rounded-[16px] border bg-panel",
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
      <NavLink href="/video" exact className={panelTabClass}>
        <BookOpenIcon data-icon="inline-start" />
        How it works
      </NavLink>
    </nav>
  )
}

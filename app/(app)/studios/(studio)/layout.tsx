import { StudioSidebar } from "@/components/studios/studio-sidebar"
import { ScrollArea } from "@/components/ui/scroll-area"

/** Every studio is its sidebar beside one page that scrolls. */
export default function StudioPagesLayout({
  children,
}: {
  children: React.ReactNode
}) {
  // The top border closes off the navbar, so the sidebar's edge meets a line.
  return (
    <div className="flex min-h-0 flex-1 max-lg:flex-col lg:border-t">
      <StudioSidebar />
      <ScrollArea className="min-h-0 flex-1">
        {/* The sidebar stays on the window's edge; only the page is capped.
            A studio's backdrop is placed against the full width, not the cap. */}
        <div className="relative min-h-full">
          <div className="mx-auto flex min-h-full w-full max-w-page flex-col gap-7 px-4 pt-4 pb-8 lg:px-6 lg:pt-7">
            {children}
          </div>
        </div>
      </ScrollArea>
    </div>
  )
}

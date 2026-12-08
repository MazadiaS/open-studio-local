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
        <div className="relative flex min-h-full flex-col gap-7 px-4 pt-4 pb-8 lg:px-6 lg:pt-7">
          {children}
        </div>
      </ScrollArea>
    </div>
  )
}

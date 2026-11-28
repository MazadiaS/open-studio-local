import { ControlRail } from "@/components/video/control-rail"

export default function VideoLayout({ children }: LayoutProps<"/video">) {
  return (
    <div className="flex min-h-0 flex-1 gap-3 px-4 pt-1 pb-4">
      <ControlRail />
      <section className="flex min-w-0 flex-1 flex-col overflow-clip rounded-[16px] border bg-panel">
        {children}
      </section>
    </div>
  )
}

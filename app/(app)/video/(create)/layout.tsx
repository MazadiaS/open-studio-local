import { ControlRail } from "@/components/video/control-rail"
import { Panel } from "@/components/video/panel"

export default function CreateVideoLayout({ children }: LayoutProps<"/video">) {
  return (
    <>
      <ControlRail />
      <Panel>{children}</Panel>
    </>
  )
}

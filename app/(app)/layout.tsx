import { PendingTaskRedirect } from "@/components/pending-task-redirect"
import { TabBar } from "@/components/tab-bar"
import { TopNav } from "@/components/top-nav"

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <PendingTaskRedirect />
      <TopNav />
      <main className="flex min-h-0 flex-1 flex-col">{children}</main>
      <TabBar />
    </>
  )
}

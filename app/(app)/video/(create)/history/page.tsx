import type { Metadata } from "next"

import { JobFeed } from "@/components/video/job-feed"
import { PanelHeader, PanelTabs } from "@/components/video/panel"

export const metadata: Metadata = { title: "Video history" }

export default function HistoryPage() {
  return (
    <>
      <PanelHeader>
        <PanelTabs />
      </PanelHeader>
      <JobFeed kind="video" />
    </>
  )
}

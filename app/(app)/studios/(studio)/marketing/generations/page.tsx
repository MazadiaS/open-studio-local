import type { Metadata } from "next"

import { StudioGenerations } from "@/components/studios/studio-generations"

export const metadata: Metadata = { title: "My generations · Marketing Studio" }

export default function MarketingGenerationsPage() {
  return (
    <StudioGenerations
      kind="marketing"
      title="My generations"
      unit="ad"
      empty="Ads your organization makes show up here."
    />
  )
}

import type { Metadata } from "next"

import { StudioGenerations } from "@/components/studios/studio-generations"

export const metadata: Metadata = { title: "My generations · Lipsync Studio" }

export default function LipsyncGenerationsPage() {
  return (
    <StudioGenerations
      kind="lipsync"
      title="My generations"
      unit="video"
      empty="Talking videos your organization makes show up here."
    />
  )
}

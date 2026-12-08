import type { Metadata } from "next"

import { StudioGenerations } from "@/components/studios/studio-generations"

export const metadata: Metadata = { title: "My generations · Cinema Studio" }

export default function CinemaGenerationsPage() {
  return (
    <StudioGenerations
      kind="cinema"
      title="My generations"
      unit="shot"
      empty="Shots your organization directs show up here."
    />
  )
}

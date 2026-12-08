import type { Metadata } from "next"

import { LipsyncStudio } from "@/components/studios/lipsync-studio"

export const metadata: Metadata = { title: "Lipsync Studio" }

export default function LipsyncStudioPage() {
  return <LipsyncStudio />
}

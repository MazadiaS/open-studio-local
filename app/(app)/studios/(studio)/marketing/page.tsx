import type { Metadata } from "next"

import { MarketingStudio } from "@/components/studios/marketing-studio"

export const metadata: Metadata = { title: "Marketing Studio" }

export default function MarketingStudioPage() {
  return <MarketingStudio />
}

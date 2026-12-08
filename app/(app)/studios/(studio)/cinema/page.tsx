import type { Metadata } from "next"

import { CinemaStudio } from "@/components/studios/cinema-studio"

export const metadata: Metadata = { title: "Cinema Studio" }

export default function CinemaStudioPage() {
  return <CinemaStudio />
}

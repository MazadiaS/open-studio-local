import type { Metadata } from "next"

import { MobilePane } from "@/components/studio/studio-layout"
import { PresetPicker } from "@/components/video/preset-picker"

export const metadata: Metadata = { title: "Choose a preset" }

export default function PresetPickerPage() {
  return (
    <>
      <MobilePane />
      <PresetPicker />
    </>
  )
}

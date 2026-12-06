import type { Metadata } from "next"

import { PresetPicker } from "@/components/video/preset-picker"

export const metadata: Metadata = { title: "Choose a preset" }

export default function PresetPickerPage() {
  return <PresetPicker />
}

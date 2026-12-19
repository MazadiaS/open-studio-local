import type { Metadata } from "next"

import { AudioStudio } from "@/components/audio/audio-studio"
import { NotInstalled } from "@/components/not-installed"

export const metadata: Metadata = { title: "Audio" }

export default function AudioPage() {
  return (
    <>
      <NotInstalled feature="Voiceover" needs="a text-to-speech model wired into the app" />
      <AudioStudio />
    </>
  )
}

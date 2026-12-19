import type { Metadata } from "next"
import { FilmIcon } from "lucide-react"

import { RemakeList } from "@/components/remake/remake-list"
import { ScrollArea } from "@/components/ui/scroll-area"

export const metadata: Metadata = { title: "Scene Remake" }

export default function RemakePage() {
  return (
    <ScrollArea className="min-h-0 flex-1">
      <div className="mx-auto flex w-full max-w-288 flex-col gap-8 px-4 pt-6 pb-8 sm:pt-12">
        <div className="flex flex-col gap-3.5">
          <FilmIcon aria-hidden="true" className="size-6.5" />
          <h1 className="font-heading text-[28px]/8 font-bold tracking-[-0.02em] uppercase sm:text-[40px]/11">
            Scene <span className="text-primary">Remake</span>
          </h1>
          <p className="max-w-2xl text-sm/5 text-muted-foreground">
            Upload a scene, paste a link or describe it; mark who to replace and with whom; get the
            same scene back, same cuts and the original sound, with your cast. Runs on this PC:
            shots and transcript on the CPU, keyframes with Qwen-Image-Edit, every shot re-animated
            with MiniMax H3.
          </p>
        </div>
        <RemakeList />
      </div>
    </ScrollArea>
  )
}

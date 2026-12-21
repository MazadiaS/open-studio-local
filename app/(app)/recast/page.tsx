import type { Metadata } from "next"
import { WandSparklesIcon } from "lucide-react"

import { RecastList } from "@/components/recast/recast-list"
import { ScrollArea } from "@/components/ui/scroll-area"

export const metadata: Metadata = { title: "Recast" }

export default function RecastPage() {
  return (
    <ScrollArea className="min-h-0 flex-1">
      <div className="mx-auto flex w-full max-w-288 flex-col gap-8 px-4 pt-6 pb-8 sm:pt-12">
        <div className="flex flex-col gap-3.5">
          <WandSparklesIcon aria-hidden="true" className="size-6.5" />
          <h1 className="font-heading text-[28px]/8 font-bold tracking-[-0.02em] uppercase sm:text-[40px]/11">
            <span className="text-primary">Recast</span> a clip
          </h1>
          <p className="max-w-2xl text-sm/5 text-muted-foreground">
            Upload 4-30 seconds of video and your reference pictures. Restyle the whole clip while it keeps its motion and
            camera, swap just the things you click (tracked through the clip, repainted from a picture), or let Auto use the
            pictures as they are. Runs on this PC: SAM2 tracking, Qwen-Image-Edit keyframes, Wan VACE in 5-second windows,
            SeedVR2 for 720p and 1080p.
          </p>
        </div>
        <RecastList />
      </div>
    </ScrollArea>
  )
}

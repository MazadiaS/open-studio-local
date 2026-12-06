import type { Metadata } from "next"
import Image from "next/image"
import { PlayIcon } from "lucide-react"

import { ScrollArea } from "@/components/ui/scroll-area"
import { PanelHeader, PanelTabs } from "@/components/video/panel"
import { VIDEO_MODELS } from "@/lib/catalog"

export const metadata: Metadata = { title: "Create video" }

function Step({
  title,
  description,
  children,
}: {
  title: string
  description: string
  children: React.ReactNode
}) {
  return (
    <li className="flex min-w-0 flex-col gap-4">
      {children}
      <div className="flex flex-col gap-2">
        <h2 className="font-heading text-base/5 font-bold uppercase">{title}</h2>
        <p className="text-[13px]/4.75 text-muted-foreground">{description}</p>
      </div>
    </li>
  )
}

export default function CreateVideoPage() {
  return (
    <>
      <PanelHeader>
        <PanelTabs />
      </PanelHeader>
      <ScrollArea className="min-h-0 flex-1">
        <div className="flex flex-col gap-9 px-5 pt-8 pb-8 xl:px-12 xl:pt-18 xl:pb-12">
          <div className="flex flex-col gap-2.5">
            <h1 className="font-heading text-[28px]/8 font-bold sm:text-[40px]/11 tracking-[-0.02em] uppercase">
              Make videos in one click
            </h1>
            <p className="text-sm/5 text-muted-foreground">
              Camera presets for every move, {VIDEO_MODELS.length} video models,
              and start and end frames when you need control.
            </p>
          </div>

          <ol className="grid gap-6 xl:grid-cols-3">
            <Step
              title="Add image"
              description="Pin the first and last frame, or skip it and describe the shot"
            >
              <div
                aria-hidden="true"
                className="relative flex h-59 flex-col items-center justify-center gap-2.5 overflow-clip rounded-[16px] border border-dashed border-white/16 bg-card"
              >
                <span className="font-heading text-base/5 font-bold uppercase">
                  Add a frame
                </span>
                <span className="text-xs/4 text-muted-foreground">
                  or start from a prompt alone
                </span>
                <Image
                  src="/art/explore/frame.jpg"
                  alt=""
                  width={132}
                  height={88}
                  className="absolute -bottom-7.5 left-4 h-22 w-33 -rotate-7 rounded-lg border-2 border-primary object-cover"
                />
              </div>
            </Step>

            <Step
              title="Choose preset"
              description="Pick a camera move, or keep General for full control"
            >
              <div
                aria-hidden="true"
                className="flex h-59 items-center justify-center gap-2.5 overflow-clip rounded-[16px] bg-card"
              >
                <Image
                  src="/art/presets/low-angle.jpg"
                  alt=""
                  width={96}
                  height={150}
                  className="h-37.5 w-24 shrink-0 rounded-lg object-cover opacity-60"
                />
                <Image
                  src="/art/presets/360-orbit.jpg"
                  alt=""
                  width={132}
                  height={184}
                  className="h-46 w-33 shrink-0 rounded-[12px] border-2 border-primary object-cover"
                />
                <Image
                  src="/art/presets/timelapse.jpg"
                  alt=""
                  width={96}
                  height={150}
                  className="h-37.5 w-24 shrink-0 rounded-lg object-cover opacity-60"
                />
              </div>
            </Step>

            <Step
              title="Get video"
              description="Generate uses your organization's credits; the cost shows on the button"
            >
              <div
                aria-hidden="true"
                className="flex h-59 items-center justify-center overflow-clip rounded-[16px] bg-black"
              >
                <div className="relative flex h-4/5 w-[86%] items-center justify-center overflow-clip rounded-xl border-3 border-foreground">
                  <Image
                    src="/art/explore/video.jpg"
                    alt=""
                    fill
                    sizes="33vw"
                    className="object-cover"
                  />
                  <span className="relative flex size-11 items-center justify-center rounded-full bg-background/55">
                    <PlayIcon className="size-4 fill-current" />
                  </span>
                </div>
              </div>
            </Step>
          </ol>
        </div>
      </ScrollArea>
    </>
  )
}

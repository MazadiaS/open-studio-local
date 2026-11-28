import type { Metadata } from "next"
import { ImageIcon, PlayIcon } from "lucide-react"

import { PanelHeader, PanelTabs } from "@/components/video/panel"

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
    <li className="flex flex-col gap-4">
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
      <div className="flex flex-1 flex-col gap-9 overflow-y-auto px-12 pt-18 pb-12">
        <div className="flex flex-col gap-2.5">
          <h1 className="font-heading text-[40px]/11 font-bold tracking-[-0.02em] uppercase">
            Make videos in one click
          </h1>
          <p className="text-sm/5 text-muted-foreground">
            250+ presets for camera control, framing, and high-quality VFX – or
            use the general preset for manual control.
          </p>
        </div>

        <ol className="grid gap-6 lg:grid-cols-3">
          <Step
            title="Add image"
            description="Upload or generate an image to start your animation"
          >
            <button
              type="button"
              className="relative flex h-59 flex-col items-center justify-center gap-2.5 overflow-clip rounded-[16px] border border-dashed border-white/16 bg-card outline-none transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <ImageIcon aria-hidden="true" strokeWidth={1.5} className="size-6.5" />
              <span className="font-heading text-base/5 font-bold uppercase">
                Upload image
              </span>
              <span className="text-xs/4 text-muted-foreground">
                or paste from clipboard
              </span>
              <span
                aria-hidden="true"
                className="absolute -bottom-14.5 left-4 h-22 w-33 origin-top-left -rotate-7 rounded-lg border-2 border-primary bg-origin-border"
                style={{
                  backgroundImage:
                    "linear-gradient(in oklab 135deg, #FF3D6E 0%, #7A2BD9 45%, #19C8E6 100%)",
                }}
              />
            </button>
          </Step>

          <Step
            title="Choose preset"
            description="Pick a preset to control your image movement"
          >
            <div
              aria-hidden="true"
              className="flex h-59 items-center justify-center gap-2.5 overflow-clip rounded-[16px] bg-card"
            >
              <div
                className="h-37.5 w-24 shrink-0 rounded-lg opacity-60"
                style={{
                  backgroundImage:
                    "linear-gradient(in oklab 180deg, #4A4640 0%, #22201D 100%)",
                }}
              />
              <div
                className="h-46 w-33 shrink-0 rounded-[12px] border-2 border-primary bg-origin-border"
                style={{
                  backgroundImage:
                    "linear-gradient(in oklab 170deg, #C9D6C2 0%, #6E8F6A 45%, #27402F 100%)",
                }}
              />
              <div
                className="h-37.5 w-24 shrink-0 rounded-lg opacity-60"
                style={{
                  backgroundImage:
                    "linear-gradient(in oklab 180deg, #3A4350 0%, #1B1F26 100%)",
                }}
              />
            </div>
          </Step>

          <Step
            title="Get video"
            description="Click generate to create your final animated video!"
          >
            <div
              aria-hidden="true"
              className="flex h-59 items-center justify-center overflow-clip rounded-[16px] bg-black"
            >
              <div
                className="flex h-4/5 w-[86%] items-center justify-center rounded-xl border-3 border-foreground bg-origin-border"
                style={{
                  backgroundImage:
                    "linear-gradient(in oklab 120deg, #0E1A3A 0%, #D9304F 40%, #F2B631 62%, #12244D 100%)",
                }}
              >
                <span className="flex size-11 items-center justify-center rounded-full bg-background/55">
                  <PlayIcon className="size-4 fill-current" />
                </span>
              </div>
            </div>
          </Step>
        </ol>
      </div>
    </>
  )
}

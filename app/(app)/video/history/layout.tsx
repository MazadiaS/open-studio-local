import type { Metadata } from "next"
import Link from "next/link"
import {
  DownloadIcon,
  HeartIcon,
  LayoutGridIcon,
  Maximize2Icon,
  PlayIcon,
  Rows2Icon,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import { Progress, ProgressValue } from "@/components/ui/progress"
import { Slider } from "@/components/ui/slider"
import { Spinner } from "@/components/ui/spinner"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { GenerationMeta } from "@/components/video/generation-meta"
import { PanelHeader, PanelTabs } from "@/components/video/panel"
import { generations, pendingGeneration } from "@/lib/generations"

export const metadata: Metadata = { title: "History" }

const viewToggleClass =
  "gap-1.5 rounded-md text-[13px] text-muted-foreground aria-pressed:bg-secondary aria-pressed:font-semibold aria-pressed:text-foreground"

/**
 * The history feed. It stays mounted while a generation's detail view, the
 * nested `[id]` route, opens over it as `children`.
 */
export default function HistoryLayout({
  children,
}: LayoutProps<"/video/history">) {
  return (
    <>
      <PanelHeader>
        <PanelTabs />
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2.5">
            <Maximize2Icon
              aria-hidden="true"
              className="size-3.5 text-muted-foreground"
            />
            <Slider
              defaultValue={[100]}
              aria-label="Thumbnail size"
              className="data-horizontal:w-24 [&_[data-slot=slider-range]]:bg-transparent"
            />
          </div>
          <ToggleGroup defaultValue={["list"]} spacing={0.5} aria-label="Layout">
            <ToggleGroupItem value="list" className={viewToggleClass}>
              <Rows2Icon data-icon="inline-start" />
              List
            </ToggleGroupItem>
            <ToggleGroupItem value="grid" className={viewToggleClass}>
              <LayoutGridIcon data-icon="inline-start" />
              Grid
            </ToggleGroupItem>
          </ToggleGroup>
        </div>
      </PanelHeader>

      <ul className="flex flex-1 flex-col gap-4 overflow-y-auto px-4 pb-4">
        <li className="flex shrink-0 gap-4">
          <div
            className="flex h-122 min-w-0 flex-1 flex-col items-center justify-center gap-4.5 rounded-xl border bg-origin-border"
            style={{
              backgroundImage:
                "radial-gradient(ellipse 60% 70% at 50% 45% in oklab, #D1FE171A 0%, #D1FE1700 70%), linear-gradient(in oklab 135deg, #1A1B1F 0%, #141518 100%)",
            }}
          >
            <Spinner className="size-11 text-primary" />
            <div className="flex flex-col items-center gap-1.5">
              <p className="font-heading text-lg/5.5 font-bold tracking-[-0.01em] uppercase">
                Generating your video
              </p>
              <p className="text-[13px]/4 text-muted-foreground">
                Usually takes 1–2 minutes. You can keep creating.
              </p>
            </div>
            <Progress
              value={pendingGeneration.progress}
              aria-label="Generation progress"
              className="w-76 flex-nowrap items-center"
            >
              <ProgressValue className="order-last ml-0 text-[13px]/4 font-semibold text-foreground" />
            </Progress>
            <Button variant="secondary" className="rounded-md px-3.5 text-[13px] font-semibold">
              Cancel
            </Button>
          </div>
          <GenerationMeta
            className="justify-between"
            model={pendingGeneration.model}
            specs={[
              pendingGeneration.resolution,
              pendingGeneration.duration,
              pendingGeneration.aspectRatio,
            ]}
            timestamp="Just now"
            status={
              <p className="flex items-center gap-1.5 text-xs/4 font-semibold text-primary">
                <span className="size-1.5 rounded-full bg-primary" />
                In progress
              </p>
            }
          />
        </li>

        {generations.map((generation) => (
          <li key={generation.id} className="flex shrink-0 gap-4">
            <div
              className="relative h-122 min-w-0 flex-1 overflow-clip rounded-xl"
              style={{ backgroundImage: generation.gradient }}
            >
              <Link
                href={`/video/history/${generation.id}`}
                className="group absolute inset-0 flex items-center justify-center outline-none"
              >
                <span className="flex size-14 items-center justify-center rounded-full bg-background/50 transition-colors group-hover:bg-background/70 group-focus-visible:ring-3 group-focus-visible:ring-ring/50">
                  <PlayIcon className="size-5 fill-current" />
                </span>
                <span className="sr-only">Open video</span>
              </Link>
              <div className="absolute top-3 right-3 flex gap-1.5">
                <Button
                  variant="secondary"
                  size="icon"
                  aria-label="Like"
                  className="rounded-md bg-background/60"
                >
                  <HeartIcon />
                </Button>
                <Button
                  variant="secondary"
                  size="icon"
                  aria-label="Download"
                  className="rounded-md bg-background/60"
                >
                  <DownloadIcon />
                </Button>
              </div>
            </div>
            <GenerationMeta
              model={generation.model}
              specs={[
                generation.resolution,
                generation.duration,
                generation.aspectRatio,
              ]}
              timestamp={generation.createdAt}
            />
          </li>
        ))}
      </ul>

      {children}
    </>
  )
}

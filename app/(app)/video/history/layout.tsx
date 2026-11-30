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
import { Slider } from "@/components/ui/slider"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { GenerationMeta } from "@/components/video/generation-meta"
import { JobFeed } from "@/components/video/job-feed"
import { PanelHeader, PanelTabs } from "@/components/video/panel"
import { generations } from "@/lib/generations"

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
        <JobFeed />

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

import type { Metadata } from "next"
import Link from "next/link"
import {
  AudioLinesIcon,
  ChevronRightIcon,
  ImageIcon,
  ScissorsIcon,
  VideoIcon,
  type LucideIcon,
} from "lucide-react"

import { NewBadge } from "@/components/new-badge"
import { PresetCard } from "@/components/preset-card"
import { buttonVariants } from "@/components/ui/button"
import { trendingPresets } from "@/lib/presets"
import { cn } from "@/lib/utils"

export const metadata: Metadata = { title: "Explore" }

const highlights = [
  {
    title: "Aurora 2.0 is here",
    description: "Cinematic 1080p video with native audio, from a single prompt",
    gradient:
      "linear-gradient(in oklab 140deg, #0B1030 0%, #27348F 40%, #E0457B 80%, #F7B267 100%)",
    cta: { label: "Try now", href: "/video" },
  },
  {
    title: "Start and end frames",
    description:
      "Pin the first and last shot, and let the model direct what happens between",
    gradient:
      "linear-gradient(in oklab 200deg, #F6E0B5 0%, #E08E45 40%, #8C2F39 75%, #2B0F1C 100%)",
  },
  {
    title: "250+ camera presets",
    description: "Dolly zooms, FPV drones and bullet time, applied in one click",
    gradient:
      "linear-gradient(in oklab 160deg, #C8E7E1 0%, #4FA3A5 40%, #1F4E5F 75%, #0C1C24 100%)",
  },
]

type Tool = {
  title: string
  description: string
  icon: LucideIcon
  /** Tools without a screen yet have no link. */
  href?: string
  featured?: boolean
}

const tools: Tool[] = [
  {
    title: "Create Video",
    description: "Turn a prompt or image into video",
    icon: VideoIcon,
    href: "/video",
    featured: true,
  },
  {
    title: "Edit Video",
    description: "Restyle, extend or swap elements",
    icon: ScissorsIcon,
  },
  {
    title: "Image",
    description: "Generate stills to use as frames",
    icon: ImageIcon,
  },
  {
    title: "Audio",
    description: "Add voice, music and sound effects",
    icon: AudioLinesIcon,
  },
]

function ToolCard({ tool }: { tool: Tool }) {
  const Icon = tool.icon
  const className = cn(
    "flex h-29 flex-col justify-between rounded-xl border bg-card p-4 outline-none transition-colors",
    tool.featured && "border-primary/35",
    tool.href && "hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
  )
  const content = (
    <>
      <div className="flex items-center justify-between">
        <Icon
          aria-hidden="true"
          strokeWidth={1.7}
          className={cn("size-5.5", tool.featured && "text-primary")}
        />
        {tool.featured && <NewBadge className="h-5 rounded-sm px-1.75" />}
      </div>
      <div className="flex flex-col gap-0.75">
        <h3 className="text-[15px]/4.5 font-semibold">{tool.title}</h3>
        <p className="text-[13px]/4 text-muted-foreground">{tool.description}</p>
      </div>
    </>
  )

  return tool.href ? (
    <Link href={tool.href} className={className}>
      {content}
    </Link>
  ) : (
    <div className={className}>{content}</div>
  )
}

export default function ExplorePage() {
  return (
    <div className="flex flex-1 flex-col gap-7 overflow-y-auto px-4 pt-2 pb-4">
      <section aria-label="Highlights" className="grid shrink-0 gap-4 md:grid-cols-3">
        {highlights.map((highlight) => (
          <article key={highlight.title} className="flex flex-col gap-3.5">
            <div
              className="flex h-64.5 items-end rounded-xl p-4"
              style={{ backgroundImage: highlight.gradient }}
            >
              {highlight.cta && (
                <Link
                  href={highlight.cta.href}
                  className={cn(
                    buttonVariants({ size: "lg" }),
                    "px-3.5 text-[13px] font-semibold"
                  )}
                >
                  {highlight.cta.label}
                </Link>
              )}
            </div>
            <div className="flex flex-col gap-1">
              <h2 className="font-heading text-[15px]/4.5 font-bold uppercase">
                {highlight.title}
              </h2>
              <p className="text-[13px]/4.75 text-muted-foreground">
                {highlight.description}
              </p>
            </div>
          </article>
        ))}
      </section>

      <section
        aria-label="Tools"
        className="grid shrink-0 grid-cols-2 gap-3 lg:grid-cols-4"
      >
        {tools.map((tool) => (
          <ToolCard key={tool.title} tool={tool} />
        ))}
      </section>

      <section className="flex shrink-0 flex-col gap-3.5">
        <div className="flex items-center justify-between">
          <h2 className="font-heading text-xl/6 font-bold tracking-[-0.01em] uppercase">
            Trending presets
          </h2>
          <Link
            href="/video/presets"
            className={cn(
              buttonVariants({ variant: "link", size: "sm" }),
              "px-0 text-[13px] text-soft"
            )}
          >
            View all
            <ChevronRightIcon data-icon="inline-end" />
          </Link>
        </div>
        <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-6">
          {trendingPresets.map((preset) => (
            <PresetCard
              key={preset.slug}
              preset={preset}
              href="/video/presets"
              className="h-72.5"
            />
          ))}
        </div>
      </section>
    </div>
  )
}

import type { Metadata } from "next"
import Image from "next/image"
import Link from "next/link"
import {
  AudioLinesIcon,
  ChevronRightIcon,
  ImageIcon,
  ScissorsIcon,
  VideoIcon,
  type LucideIcon,
} from "lucide-react"

import { PresetCard } from "@/components/preset-card"
import { buttonVariants } from "@/components/ui/button"
import { trendingPresets } from "@/lib/presets"
import { cn } from "@/lib/utils"

export const metadata: Metadata = { title: "Explore" }

const highlights = [
  {
    title: "Seedance 2.5 is here",
    description: "Thirty-second video with native audio, from a prompt or a frame",
    image: "/art/explore/video.jpg",
    cta: { label: "Try now", href: "/video" },
  },
  {
    title: "Motion transfer and objects swap",
    description: "Upload a clip, keep the motion, and change who or what is in it",
    image: "/art/explore/edit.jpg",
    cta: { label: "Edit a clip", href: "/video/edit" },
  },
  {
    title: "Stills for every frame",
    description: "Generate or edit images, then use them as start and end frames",
    image: "/art/explore/image.jpg",
    cta: { label: "Create an image", href: "/image" },
  },
]

type Tool = {
  title: string
  description: string
  icon: LucideIcon
  href: string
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
    description: "Transfer motion or swap an element",
    icon: ScissorsIcon,
    href: "/video/edit",
  },
  {
    title: "Image",
    description: "Generate and edit stills",
    icon: ImageIcon,
    href: "/image",
  },
  {
    title: "Audio",
    description: "Turn a script into a voiceover",
    icon: AudioLinesIcon,
    href: "/audio",
  },
]

function ToolCard({ tool }: { tool: Tool }) {
  const Icon = tool.icon

  return (
    <Link
      href={tool.href}
      className={cn(
        "flex h-29 flex-col justify-between rounded-xl border bg-card p-4 outline-none transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50",
        tool.featured && "border-primary/35"
      )}
    >
      <Icon
        aria-hidden="true"
        strokeWidth={1.7}
        className={cn("size-5.5", tool.featured && "text-primary")}
      />
      <div className="flex flex-col gap-0.75">
        <h3 className="text-[15px]/4.5 font-semibold">{tool.title}</h3>
        <p className="text-[13px]/4 text-muted-foreground">{tool.description}</p>
      </div>
    </Link>
  )
}

export default function ExplorePage() {
  return (
    <div className="flex flex-1 flex-col gap-7 overflow-y-auto px-4 pt-2 pb-4">
      <section aria-label="Highlights" className="grid shrink-0 gap-4 md:grid-cols-3">
        {highlights.map((highlight, index) => (
          <article key={highlight.title} className="flex flex-col gap-3.5">
            <div className="relative flex h-64.5 items-end overflow-clip rounded-xl p-4">
              <Image
                src={highlight.image}
                alt=""
                fill
                priority={index === 0}
                sizes="(min-width: 768px) 33vw, 100vw"
                className="object-cover"
              />
              <Link
                href={highlight.cta.href}
                className={cn(
                  buttonVariants({ size: "lg" }),
                  "relative px-3.5 text-[13px] font-semibold"
                )}
              >
                {highlight.cta.label}
              </Link>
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

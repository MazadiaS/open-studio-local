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

import { NewBadge } from "@/components/new-badge"
import { FormatRail, GenreRail } from "@/components/studio-rails"
import { TrendingPresets } from "@/components/trending-presets"
import { buttonVariants } from "@/components/ui/button"
import { ScrollArea } from "@/components/ui/scroll-area"
import { formatImage, genreImage } from "@/lib/studios"
import { cn } from "@/lib/utils"

export const metadata: Metadata = { title: "Explore" }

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

const studioCardClass =
  "relative flex min-h-44.5 flex-1 flex-col justify-between gap-6 overflow-clip rounded-[18px] border bg-panel p-5 outline-none transition-colors hover:bg-card focus-visible:ring-3 focus-visible:ring-ring/50"

const eyebrowClass =
  "text-xs/4 font-semibold tracking-[0.08em] text-muted-foreground uppercase"

function RailHeader({
  title,
  hint,
  href,
  link,
}: {
  title: string
  hint?: string
  href: string
  link: string
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="flex min-w-0 items-baseline gap-2.5">
        <h2 className="font-heading text-xl/6 font-bold tracking-[-0.01em] uppercase">
          {title}
        </h2>
        {hint && (
          <p className="truncate text-[13px]/4 text-muted-foreground max-sm:hidden">
            {hint}
          </p>
        )}
      </div>
      <Link
        href={href}
        className={cn(
          buttonVariants({ variant: "link", size: "sm" }),
          "shrink-0 px-0 text-[13px] text-soft"
        )}
      >
        {link}
        <ChevronRightIcon data-icon="inline-end" />
      </Link>
    </div>
  )
}

export default function ExplorePage() {
  return (
    <ScrollArea className="min-h-0 flex-1">
      <div className="mx-auto flex w-full max-w-page flex-col gap-7 px-4 pt-2 pb-6">
        <section
          aria-label="Studios"
          className="grid shrink-0 gap-4 xl:grid-cols-[minmax(0,1fr)_28.875rem]"
        >
          <article className="relative flex flex-col justify-between gap-6 overflow-clip rounded-[18px] border bg-panel bg-radial-[circle_at_75%_50%] from-primary/9 to-transparent to-50% p-5 sm:p-7 md:min-h-93">
            <div className="flex items-center gap-2">
              <NewBadge />
              <p className="text-[13px]/4 font-semibold tracking-[0.08em] text-muted-foreground uppercase">
                Cinema Studio
              </p>
            </div>

            {/* Three genre stills, fanned: beside the copy when there is room, above it when not. */}
            <div
              aria-hidden="true"
              className="relative mx-auto aspect-530/372 w-full max-w-80 md:absolute md:top-1/2 md:right-0 md:w-77 md:max-w-none md:-translate-y-1/2 lg:w-132.5 xl:max-[1399px]:w-82"
            >
              <Image
                src={genreImage("epic")}
                alt=""
                width={200}
                height={200}
                className="absolute top-[24.2%] left-[1.1%] aspect-square w-[37.7%] -rotate-7 rounded-xl object-cover opacity-85 lg:rounded-2xl"
              />
              <Image
                src={genreImage("action")}
                alt=""
                width={200}
                height={200}
                className="absolute top-[24.2%] left-[60.4%] aspect-square w-[37.7%] rotate-7 rounded-xl object-cover opacity-85 lg:rounded-2xl"
              />
              <Image
                src={genreImage("noir")}
                alt=""
                width={250}
                height={250}
                priority
                className="absolute top-[16.4%] left-[26%] aspect-square w-[47.2%] rounded-[14px] border-2 border-white/20 object-cover lg:rounded-[18px]"
              />
            </div>

            <div className="relative flex max-w-100 flex-col gap-4.5">
              <h1 className="font-heading text-[32px]/8.5 font-bold tracking-[-0.02em] uppercase sm:text-[44px]/11.5">
                Set the camera.
                <br />
                <span className="text-primary">Shoot the impossible.</span>
              </h1>
              <p className="max-w-85 text-sm/5.25 text-soft">
                Direct the shot like a film set: pick the genre, camera, lens,
                light and movement.
              </p>
              <div className="flex flex-wrap items-center gap-2.5">
                <Link
                  href="/studios/cinema"
                  className={cn(
                    buttonVariants({ size: "lg" }),
                    "h-10 px-4 text-[13px] font-semibold"
                  )}
                >
                  Open Cinema Studio
                </Link>
                <Link
                  href="/studios"
                  className={cn(
                    buttonVariants({ variant: "secondary", size: "lg" }),
                    "h-10 px-4 text-[13px] font-semibold"
                  )}
                >
                  All studios
                </Link>
              </div>
            </div>
          </article>

          <div className="grid gap-4 sm:grid-cols-2 xl:flex xl:flex-col">
            <Link href="/studios/marketing" className={studioCardClass}>
              <p className={eyebrowClass}>Marketing Studio</p>
              <div className="flex max-w-52.5 flex-col gap-1.5">
                <h2 className="font-heading text-[22px]/6 font-bold tracking-[-0.01em] uppercase">
                  Product photo to video ad
                </h2>
                <p className="text-[13px]/4.75 text-muted-foreground">
                  From UGC to a TV spot, in six formats
                </p>
              </div>
              <div
                aria-hidden="true"
                className="absolute top-1/2 right-0 h-44.5 w-56.5 -translate-y-1/2 max-lg:hidden"
              >
                <Image
                  src={formatImage("ugc")}
                  alt=""
                  width={92}
                  height={123}
                  className="absolute top-7.5 left-0.5 h-30.75 w-23 -rotate-8 rounded-[10px] object-cover opacity-85"
                />
                <Image
                  src={formatImage("product-shot")}
                  alt=""
                  width={92}
                  height={123}
                  className="absolute top-7.5 left-32 h-30.75 w-23 rotate-8 rounded-[10px] object-cover opacity-85"
                />
                <Image
                  src={formatImage("hyper-motion")}
                  alt=""
                  width={105}
                  height={140}
                  className="absolute top-4.75 left-14.5 h-35 w-26.25 rounded-xl border-2 border-white/20 object-cover"
                />
              </div>
            </Link>

            <Link href="/studios/lipsync" className={studioCardClass}>
              <p className={eyebrowClass}>Lipsync Studio</p>
              <div className="flex max-w-52.5 flex-col gap-1.5">
                <h2 className="font-heading text-[22px]/6 font-bold tracking-[-0.01em] uppercase">
                  Make any portrait talk
                </h2>
                <p className="text-[13px]/4.75 text-muted-foreground">
                  Add a face, write the line, choose the voice
                </p>
              </div>
              <div
                aria-hidden="true"
                className="absolute top-1/2 right-5 h-36 w-45 -translate-y-1/2 overflow-clip rounded-xl max-lg:hidden"
              >
                <Image
                  src={genreImage("drama")}
                  alt=""
                  fill
                  sizes="180px"
                  className="object-cover"
                />
                <span className="absolute bottom-2.5 left-2.5 flex h-6.5 items-center gap-1.5 rounded-full bg-background/85 px-2.5 text-xs/4 font-medium">
                  <AudioLinesIcon className="size-3.5 text-primary" />
                  “I never left.”
                </span>
              </div>
            </Link>
          </div>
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
          <RailHeader
            title="Start an ad"
            hint="Pick a format, add your product"
            href="/studios/marketing"
            link="Marketing Studio"
          />
          <FormatRail />
        </section>

        <section className="flex shrink-0 flex-col gap-3.5">
          <RailHeader
            title="Direct a scene"
            hint="Pick a genre, describe the shot"
            href="/studios/cinema"
            link="Cinema Studio"
          />
          <GenreRail />
        </section>

        <section className="flex shrink-0 flex-col gap-3.5">
          <RailHeader
            title="Trending presets"
            href="/video/presets"
            link="View all"
          />
          <TrendingPresets />
        </section>
      </div>
    </ScrollArea>
  )
}

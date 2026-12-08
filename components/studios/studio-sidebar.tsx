"use client"

import { Suspense } from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import {
  ChevronLeftIcon,
  ClapperboardIcon,
  FolderIcon,
  HouseIcon,
  MegaphoneIcon,
  SpeechIcon,
  type LucideIcon,
} from "lucide-react"

import { NavLink } from "@/components/nav-link"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { useJobs } from "@/lib/jobs"
import { STUDIOS, type StudioSlug } from "@/lib/studios"
import { cn } from "@/lib/utils"

const ICONS: Record<StudioSlug, LucideIcon> = {
  cinema: ClapperboardIcon,
  lipsync: SpeechIcon,
  marketing: MegaphoneIcon,
}

const itemClass =
  "flex h-9 min-w-0 items-center gap-2.5 rounded-lg px-2.5 text-[13px] font-medium text-subtle outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 data-active:bg-secondary data-active:font-semibold data-active:text-foreground max-lg:flex-1 max-lg:justify-center max-lg:gap-2 max-lg:data-active:bg-raised"

/** The switcher's entry that leaves the studios for the hub. */
const HUB = "all"

const options: { value: string; label: string }[] = [
  ...STUDIOS.map((studio) => ({ value: studio.slug, label: studio.name })),
  { value: HUB, label: "All studios" },
]

function Sidebar({ slug }: { slug: StudioSlug }) {
  const router = useRouter()
  const jobs = useJobs(slug)
  const Icon = ICONS[slug]
  const home = `/studios/${slug}`

  return (
    <aside className="flex shrink-0 flex-col gap-2 px-4 pb-3 max-lg:border-b lg:w-56 lg:justify-between lg:gap-3 lg:border-r lg:px-2 lg:py-3">
      <div className="flex flex-col gap-2 lg:gap-3">
        <Select
          items={options}
          value={slug as string}
          onValueChange={(next) =>
            router.push(next === HUB ? "/studios" : `/studios/${next}`)
          }
        >
          <SelectTrigger
            aria-label="Studio"
            className="w-full gap-2.25 rounded-[10px] px-2 text-[13px] font-semibold data-[size=default]:h-11"
          >
            <span className="flex min-w-0 items-center gap-2.25">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-[7px] bg-primary text-primary-foreground">
                <Icon aria-hidden="true" className="size-3.5" />
              </span>
              <SelectValue />
            </span>
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false} align="start">
            <SelectGroup>
              {options.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>

        {/* Two equal tabs below `lg`, where there is no column to list them in. */}
        <nav
          aria-label="Studio"
          className="flex gap-1 max-lg:rounded-[12px] max-lg:bg-card max-lg:p-1 lg:flex-col lg:gap-0.5"
        >
          <NavLink href={home} exact className={itemClass}>
            <HouseIcon aria-hidden="true" className="size-4 shrink-0" />
            Home
          </NavLink>
          <NavLink href={`${home}/generations`} className={itemClass}>
            <FolderIcon aria-hidden="true" className="size-4 shrink-0" />
            <span className="truncate lg:flex-1">My generations</span>
            <span className="text-xs font-normal text-faint tabular-nums">
              {jobs.length}
            </span>
          </NavLink>
        </nav>
      </div>

      {/* Below `lg` the way back to the hub is the last entry of the switcher. */}
      <Link href="/studios" className={cn(itemClass, "max-lg:hidden")}>
        <ChevronLeftIcon aria-hidden="true" className="size-4 shrink-0" />
        All studios
      </Link>
    </aside>
  )
}

function ActiveSidebar() {
  const pathname = usePathname()
  const studio = STUDIOS.find(
    (candidate) =>
      pathname === `/studios/${candidate.slug}` ||
      pathname.startsWith(`/studios/${candidate.slug}/`)
  )
  return studio ? <Sidebar slug={studio.slug} /> : null
}

/**
 * The navigation every studio shares: which studio this is, its home and
 * what was made in it. A column from `lg` up; below it, the switcher and two
 * tabs stacked above the page.
 */
export function StudioSidebar() {
  return (
    <Suspense>
      <ActiveSidebar />
    </Suspense>
  )
}

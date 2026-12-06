"use client"

import { Suspense } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"

const tabClass =
  "flex h-9 items-center border-b-2 border-transparent text-sm text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:text-foreground data-active:border-primary data-active:font-semibold data-active:text-foreground"

const tabs = [
  { href: "/video", label: "Create Video" },
  { href: "/video/edit", label: "Edit Video" },
]

function Tabs({ pathname }: { pathname?: string }) {
  const editing = pathname?.startsWith("/video/edit")

  return (
    <nav aria-label="Video tools" className="flex shrink-0 gap-5 border-b">
      {tabs.map((tab) => {
        const active =
          pathname !== undefined && (tab.href === "/video/edit") === editing
        return (
          <Link
            key={tab.href}
            href={tab.href}
            data-active={active ? "" : undefined}
            aria-current={active ? "page" : undefined}
            className={tabClass}
          >
            {tab.label}
          </Link>
        )
      })}
    </nav>
  )
}

function ActiveTabs() {
  return <Tabs pathname={usePathname()} />
}

/** Switches the rail between creating a video and editing a clip. */
export function RailTabs() {
  return (
    <Suspense fallback={<Tabs />}>
      <ActiveTabs />
    </Suspense>
  )
}

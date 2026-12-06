"use client"

import { useState } from "react"
import Link from "next/link"
import { SearchIcon, XIcon } from "lucide-react"

import { PresetCard } from "@/components/preset-card"
import { buttonVariants } from "@/components/ui/button"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group"
import { ScrollArea } from "@/components/ui/scroll-area"
import { PanelHeader } from "@/components/video/panel"
import { presets } from "@/lib/presets"
import { selectPreset, useSelectedPreset } from "@/lib/video-draft"
import { cn } from "@/lib/utils"

/** Picks the camera preset for the next video. */
export function PresetPicker() {
  const selected = useSelectedPreset()
  const [query, setQuery] = useState("")

  const matches = presets.filter((preset) =>
    preset.name.toLowerCase().includes(query.trim().toLowerCase())
  )

  return (
    <>
      <PanelHeader className="h-15">
        <div className="flex min-w-0 items-baseline gap-2.5">
          <h1 className="font-heading text-lg/5.5 font-bold whitespace-nowrap uppercase">
            Camera presets
          </h1>
          <p className="truncate text-[13px] text-muted-foreground max-sm:hidden">
            {presets.length} moves, on every model
          </p>
        </div>
        <div className="flex min-w-0 items-center gap-2">
          <InputGroup className="h-9 w-50 min-w-0 shrink border-transparent dark:bg-muted">
            <InputGroupAddon>
              <SearchIcon />
            </InputGroupAddon>
            <InputGroupInput
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search presets"
              aria-label="Search presets"
            />
          </InputGroup>
          <Link
            href="/video"
            className={cn(
              buttonVariants({ variant: "secondary", size: "icon-lg" }),
              "bg-muted"
            )}
          >
            <XIcon />
            <span className="sr-only">Close preset picker</span>
          </Link>
        </div>
      </PanelHeader>
      {matches.length === 0 ? (
        <Empty className="flex-1">
          <EmptyHeader>
            <EmptyTitle>No presets match “{query.trim()}”</EmptyTitle>
            <EmptyDescription>Try a camera move, like orbit or zoom.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <ScrollArea className="min-h-0 flex-1">
          <div className="grid grid-cols-2 sm:grid-cols-[repeat(auto-fill,minmax(190px,1fr))] content-start gap-2.5 px-4 pt-1 pb-4">
            {matches.map((preset) => (
              <PresetCard
                key={preset.slug}
                preset={preset}
                selected={preset.slug === selected.slug}
                href="/video"
                onSelect={() => selectPreset(preset.slug)}
                className="aspect-200/272"
              />
            ))}
          </div>
        </ScrollArea>
      )}
    </>
  )
}

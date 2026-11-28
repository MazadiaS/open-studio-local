import type { Metadata } from "next"
import Link from "next/link"
import { SearchIcon, XIcon } from "lucide-react"

import { NewBadge } from "@/components/new-badge"
import { PresetCard } from "@/components/preset-card"
import { buttonVariants } from "@/components/ui/button"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { PanelHeader } from "@/components/video/panel"
import { models, presets, selectedPreset } from "@/lib/presets"
import { cn } from "@/lib/utils"

export const metadata: Metadata = { title: "Choose a preset" }

export default function PresetPickerPage() {
  return (
    <>
      <PanelHeader className="h-15">
        <Tabs defaultValue={models[0].id} className="min-w-0">
          <TabsList
            variant="line"
            className="gap-6 p-0 group-data-horizontal/tabs:h-10"
          >
            {models.map((model) => (
              <TabsTrigger
                key={model.id}
                value={model.id}
                className="h-10 flex-none gap-2 px-0 text-muted-foreground data-active:font-semibold group-data-horizontal/tabs:after:bottom-0 group-data-horizontal/tabs:after:bg-primary"
              >
                {model.name}
                {model.isNew && <NewBadge />}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <div className="flex items-center gap-2">
          <InputGroup className="h-9 w-50 border-transparent dark:bg-muted">
            <InputGroupAddon>
              <SearchIcon />
            </InputGroupAddon>
            <InputGroupInput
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
      <div className="grid flex-1 grid-cols-[repeat(auto-fill,minmax(190px,1fr))] content-start gap-2.5 overflow-y-auto px-4 pt-1 pb-4">
        {presets.map((preset) => (
          <PresetCard
            key={preset.slug}
            preset={preset}
            selected={preset.slug === selectedPreset.slug}
            className="aspect-200/272"
          />
        ))}
      </div>
    </>
  )
}

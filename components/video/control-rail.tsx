import Link from "next/link"
import {
  AtSignIcon,
  ChevronRightIcon,
  ClockIcon,
  GemIcon,
  ImageIcon,
  PencilIcon,
  RectangleHorizontalIcon,
  SparkleIcon,
  SparklesIcon,
  Volume1Icon,
} from "lucide-react"

import { Button, buttonVariants } from "@/components/ui/button"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from "@/components/ui/input-group"
import { Label } from "@/components/ui/label"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Toggle } from "@/components/ui/toggle"
import { selectedPreset } from "@/lib/presets"
import { cn } from "@/lib/utils"

const tabClass =
  "h-9 flex-none px-0 text-muted-foreground data-active:font-semibold group-data-horizontal/tabs:after:-bottom-px group-data-horizontal/tabs:after:bg-primary"

const promptToggleClass =
  "rounded-md bg-secondary text-xs font-semibold text-foreground aria-pressed:bg-secondary"

function FrameSlot({ label }: { label: string }) {
  return (
    <button
      type="button"
      className="relative flex h-26 flex-1 flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-input bg-muted text-xs font-medium text-subtle outline-none transition-colors hover:bg-secondary focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <span className="absolute top-1.5 right-2 text-[10px]/3 text-faint">
        Optional
      </span>
      <span className="flex size-8 items-center justify-center rounded-[9px] bg-raised text-soft">
        <ImageIcon aria-hidden="true" className="size-4" />
      </span>
      {label}
    </button>
  )
}

/** The generation controls shared by every screen under /video. */
export function ControlRail() {
  return (
    <aside className="flex w-80 shrink-0 flex-col gap-2.5 overflow-y-auto pb-1">
      <Tabs defaultValue="create" className="shrink-0">
        <TabsList
          variant="line"
          className="w-full justify-start gap-5 border-b p-0 group-data-horizontal/tabs:h-9"
        >
          <TabsTrigger value="create" className={tabClass}>
            Create Video
          </TabsTrigger>
          <TabsTrigger value="edit" className={tabClass}>
            Edit Video
          </TabsTrigger>
        </TabsList>
      </Tabs>

      <div
        className="relative flex h-29.5 shrink-0 flex-col justify-end rounded-xl border border-white/8 bg-origin-border px-3.5 py-3"
        style={{
          backgroundImage: `linear-gradient(in oklab 90deg, #0B0C0ED9 0%, #0B0C0E33 60%, #0B0C0E00 100%), ${selectedPreset.gradient}`,
        }}
      >
        <p className="font-heading text-lg/5.5 font-bold tracking-[-0.01em] text-primary uppercase">
          {selectedPreset.name}
        </p>
        <p className="text-xs/4.5 text-soft">Aurora 2.0</p>
        <Link
          href="/video/presets"
          className={cn(
            buttonVariants({ variant: "outline", size: "sm" }),
            "absolute top-2.5 right-2.5 h-6.5 gap-1.5 rounded-md border-input bg-background/70 text-xs font-semibold"
          )}
        >
          <PencilIcon data-icon="inline-start" />
          Change
        </Link>
      </div>

      <div className="flex shrink-0 gap-2 rounded-xl border bg-card p-2">
        <FrameSlot label="Start frame" />
        <FrameSlot label="End frame" />
      </div>

      <InputGroup className="min-h-44 shrink-0 rounded-xl">
        <InputGroupAddon align="block-start" className="px-3 pt-3">
          <Label htmlFor="prompt" className="text-xs/4 text-muted-foreground">
            Prompt
          </Label>
        </InputGroupAddon>
        <InputGroupTextarea
          id="prompt"
          placeholder="Describe your video, like “A woman walking through a neon-lit city”. Add elements using @"
          className="px-3 py-1.5 text-sm/5.25 placeholder:text-faint md:text-sm/5.25"
        />
        <InputGroupAddon align="block-end" className="gap-1.5 px-3 pb-3">
          <Toggle size="sm" defaultPressed className={promptToggleClass}>
            <SparklesIcon className="fill-primary text-primary" />
            Enhance on
          </Toggle>
          <Toggle
            size="sm"
            defaultPressed
            aria-label="Audio on"
            className={promptToggleClass}
          >
            <Volume1Icon />
            On
          </Toggle>
          <InputGroupButton
            variant="secondary"
            size="sm"
            className="rounded-md text-xs font-semibold"
          >
            <AtSignIcon data-icon="inline-start" />
            Elements
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>

      <Button
        variant="outline"
        className="h-14 shrink-0 justify-between rounded-xl px-3.5"
      >
        <span className="flex flex-col items-start gap-0.5">
          <span className="text-[11px]/3.5 text-muted-foreground">Model</span>
          <span className="text-sm/4.5 font-semibold">Aurora 2.0</span>
        </span>
        <ChevronRightIcon data-icon="inline-end" className="text-muted-foreground" />
      </Button>

      <div className="grid shrink-0 grid-cols-3 gap-2">
        <Button variant="outline" className="h-10 justify-start gap-1.75 rounded-[12px] px-3 text-[13px] font-semibold">
          <ClockIcon data-icon="inline-start" />
          8s
        </Button>
        <Button variant="outline" className="h-10 justify-start gap-1.75 rounded-[12px] px-3 text-[13px] font-semibold">
          <RectangleHorizontalIcon data-icon="inline-start" />
          16:9
        </Button>
        <Button variant="outline" className="h-10 justify-start gap-1.75 rounded-[12px] px-3 text-[13px] font-semibold">
          <GemIcon data-icon="inline-start" />
          1080p
        </Button>
      </div>

      <Button className="mb-0.75 h-12 shrink-0 gap-2.5 rounded-[12px] text-[15px] font-semibold shadow-[0_3px_0_var(--color-primary-shadow)]">
        Generate
        <span className="flex items-center gap-1">
          <SparkleIcon data-icon="inline-end" className="fill-current" />
          30
        </span>
      </Button>
    </aside>
  )
}

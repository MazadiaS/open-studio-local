"use client"

import { useRouter } from "next/navigation"
import {
  ArrowRightLeftIcon,
  CopyIcon,
  DownloadIcon,
  EllipsisIcon,
  ForwardIcon,
  HeartIcon,
  ImageIcon,
  MaximizeIcon,
  PauseIcon,
  Volume1Icon,
  XIcon,
} from "lucide-react"

import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog"
import { Separator } from "@/components/ui/separator"
import { Slider } from "@/components/ui/slider"
import type { Generation } from "@/lib/generations"

const actionClass = "h-11 rounded-lg text-sm font-semibold"

/** Full-screen player and details for one generation, over the history feed. */
export function VideoDetail({ generation }: { generation: Generation }) {
  const router = useRouter()

  const details = [
    { label: "Model", value: generation.model },
    { label: "Preset", value: generation.preset },
    { label: "Duration", value: generation.duration },
    {
      label: "Resolution",
      value: `${generation.resolution} · ${generation.aspectRatio}`,
    },
    { label: "Created", value: generation.createdAt },
  ]

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) router.push("/video/history")
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="top-0 left-0 flex h-full max-w-none translate-x-0 translate-y-0 gap-0 rounded-none bg-background/85 p-0 ring-0 sm:max-w-none"
      >
        <div className="flex min-w-0 flex-1 items-center justify-center px-10">
          <div
            className="flex h-143.5 max-h-[calc(100%-5rem)] w-full flex-col justify-end overflow-clip rounded-xl"
            style={{ backgroundImage: generation.gradient }}
          >
            <div className="flex h-14 shrink-0 items-center gap-2 bg-linear-to-b from-transparent to-black/60 px-2.5">
              <Button variant="ghost" size="icon" aria-label="Pause">
                <PauseIcon className="fill-current" />
              </Button>
              <span className="text-xs/4 font-medium tabular-nums">
                0:03 / 0:07
              </span>
              <Slider
                defaultValue={[43]}
                aria-label="Seek"
                className="mx-1.5 min-w-0 flex-1 [&_[data-slot=slider-range]]:bg-foreground [&_[data-slot=slider-thumb]]:opacity-0 [&_[data-slot=slider-track]]:bg-foreground/25"
              />
              <Button variant="ghost" size="icon" aria-label="Mute">
                <Volume1Icon />
              </Button>
              <Button variant="ghost" size="icon" aria-label="Full screen">
                <MaximizeIcon />
              </Button>
            </div>
          </div>
        </div>

        <aside className="flex w-87 shrink-0 flex-col justify-between gap-4 overflow-y-auto border-l bg-panel p-4">
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Avatar className="size-9 after:hidden">
                  <AvatarFallback className="bg-linear-135 from-[#E6FF7A] to-[#9FD12B]" />
                </Avatar>
                <div className="flex flex-col gap-px">
                  <DialogTitle className="font-sans text-sm/4.5 font-semibold">
                    {generation.author}
                  </DialogTitle>
                  <DialogDescription className="text-xs/4">
                    Author
                  </DialogDescription>
                </div>
              </div>
              <DialogClose
                render={<Button variant="ghost" size="icon" className="rounded-md" />}
              >
                <XIcon />
                <span className="sr-only">Close</span>
              </DialogClose>
            </div>

            <section className="flex flex-col gap-2.5 rounded-[12px] border bg-card p-3.5">
              <div className="flex items-center justify-between">
                <h3 className="text-[11px]/3.5 font-semibold tracking-[0.06em] text-muted-foreground uppercase">
                  Prompt
                </h3>
                <Button
                  variant="ghost"
                  size="xs"
                  className="-my-1 -mr-2 text-xs font-medium text-soft"
                >
                  <CopyIcon data-icon="inline-start" />
                  Copy
                </Button>
              </div>
              <p className="text-[13px]/5 text-foreground/90">
                {generation.prompt}
              </p>
            </section>

            <dl className="flex flex-col rounded-[12px] border bg-card px-3.5 py-1">
              {details.map((detail, index) => (
                <div key={detail.label} className="flex flex-col">
                  {index > 0 && <Separator />}
                  <div className="flex h-10 items-center justify-between text-[13px]/4">
                    <dt className="text-muted-foreground">{detail.label}</dt>
                    <dd className="font-semibold">{detail.value}</dd>
                  </div>
                </div>
              ))}
            </dl>
          </div>

          <div className="flex flex-col gap-2 pb-0.75">
            <div className="grid grid-cols-2 gap-2">
              <Button
                className={`${actionClass} shadow-[0_3px_0_var(--color-primary-shadow)]`}
              >
                <ArrowRightLeftIcon data-icon="inline-start" />
                Recreate
              </Button>
              <Button variant="secondary" className={actionClass}>
                <ImageIcon data-icon="inline-start" />
                Reference
              </Button>
            </div>
            <div className="flex gap-2">
              <Button variant="secondary" className={`${actionClass} flex-1`}>
                <DownloadIcon data-icon="inline-start" />
                Download
              </Button>
              <Button variant="secondary" aria-label="Like" className="size-11 rounded-lg">
                <HeartIcon />
              </Button>
              <Button variant="secondary" aria-label="Share" className="size-11 rounded-lg">
                <ForwardIcon />
              </Button>
              <Button variant="secondary" aria-label="More" className="size-11 rounded-lg">
                <EllipsisIcon />
              </Button>
            </div>
          </div>
        </aside>
      </DialogContent>
    </Dialog>
  )
}

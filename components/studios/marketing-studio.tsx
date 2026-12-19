"use client"

import { useState } from "react"
import Image from "next/image"
import { useRouter } from "next/navigation"
import { CheckIcon, SparkleIcon } from "lucide-react"

import { GenerateButton } from "@/components/studio/generate-button"
import { OptionSelect } from "@/components/studio/option-select"
import { ResolutionSelect } from "@/components/studio/resolution-select"
import { UploadSlot } from "@/components/studio/upload-slot"
import {
  Composer,
  ComposerPrompt,
  pillSelectClass,
} from "@/components/studios/composer"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import {
  MARKETING_DURATIONS,
  MARKETING_MODEL,
  toCredits,
  type AspectRatio,
  type Resolution,
  UNTIMED_RESOLUTIONS,
} from "@/lib/catalog"
import type { MarketingSettings } from "@/lib/generation"
import { pickedFormat } from "@/lib/studio-draft"
import {
  MARKETING_ASPECT_RATIOS,
  MARKETING_FORMATS,
  MARKETING_MAX_PRODUCTS,
  formatImage,
} from "@/lib/studios"
import type { Upload } from "@/lib/upload"

const slotClass =
  "h-18 w-19.5 shrink-0 rounded-xl sm:h-auto [&>span:last-of-type]:font-heading [&>span:last-of-type]:text-[10px]/3.5 [&>span:last-of-type]:tracking-[0.04em] [&>span:last-of-type]:uppercase"

/**
 * Marketing Studio: add photos of the product, pick an ad format from the
 * cards, optionally brief it in the composer, and generate.
 */
export function MarketingStudio() {
  const router = useRouter()
  // Explore can open the studio with a format already picked.
  const [format, setFormat] = useState(
    () => pickedFormat() ?? MARKETING_FORMATS[0].id
  )
  const [products, setProducts] = useState<Upload[]>([])
  /** How many product photos are uploading right now. */
  const [uploading, setUploading] = useState(0)
  const [brief, setBrief] = useState("")
  const [duration, setDuration] = useState<number>(MARKETING_DURATIONS[0])
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>("9:16")
  const [resolution, setResolution] = useState<Resolution>("480p")

  // A photo still uploading is not in `products` yet: Generate waits for it,
  // or the ad would be made, and charged, from the earlier photos alone.
  const settings: MarketingSettings | null =
    products.length > 0 && uploading === 0
      ? {
          kind: "marketing",
          prompt: brief.trim(),
          format,
          products: products.map((product) => product.key),
          duration,
          aspectRatio,
          resolution,
        }
      : null

  return (
    <>
      {/* The studio's own light, behind the hero. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-130 bg-linear-to-b from-primary/11 to-transparent"
      />

      <div className="relative flex flex-col items-center gap-4 pt-4 lg:pt-6">
        <p className="text-[13px]/4 font-semibold tracking-[0.08em] text-muted-foreground uppercase">
          Marketing Studio
        </p>
        <h1 className="max-w-190 text-center font-heading text-[30px]/8.5 font-bold tracking-[-0.02em] uppercase sm:text-[44px]/12 xl:text-[56px]/14.5">
          From product photo to video ad
        </h1>
      </div>

      <Composer>
        <div className="flex min-w-0 flex-1 flex-col gap-3.5">
          <ComposerPrompt
            value={brief}
            maxLength={2000}
            onChange={(event) => setBrief(event.target.value)}
            placeholder="Describe what happens in the ad, or leave it to the format"
            aria-label="Brief"
          />
          <div className="flex flex-wrap items-center gap-1.5">
            <OptionSelect
              label="Format"
              value={format}
              onValueChange={setFormat}
              options={MARKETING_FORMATS.map((candidate) => ({
                value: candidate.id,
                label: candidate.name,
                description: candidate.description,
              }))}
              className={pillSelectClass}
            />
            <OptionSelect
              label="Aspect ratio"
              value={aspectRatio}
              onValueChange={setAspectRatio}
              options={MARKETING_ASPECT_RATIOS.map((value) => ({
                value,
                label: value,
              }))}
              className={pillSelectClass}
            />
            <ResolutionSelect
              value={resolution}
              onValueChange={setResolution}
              resolutions={MARKETING_MODEL.resolutions}
              className={pillSelectClass}
            />
            <OptionSelect
              label="Duration"
              value={duration}
              onValueChange={setDuration}
              options={MARKETING_DURATIONS.map((value) => ({
                value,
                label: `${value}s`,
              }))}
              className={pillSelectClass}
            />
          </div>
        </div>

        <div className="flex shrink-0 gap-2">
          {products.map((product) => (
            <UploadSlot
              key={product.key}
              kind="image"
              label="Product"
              value={product}
              onChange={() =>
                setProducts((current) =>
                  current.filter((candidate) => candidate.key !== product.key)
                )
              }
              className={slotClass}
            />
          ))}
          {products.length < MARKETING_MAX_PRODUCTS && (
            <UploadSlot
              // A fresh slot after each upload.
              key={products.length}
              kind="image"
              label={products.length === 0 ? "Product" : "Add photo"}
              value={null}
              // Appended to the list as it is when the upload lands, so a
              // photo removed in the meantime is not brought back.
              onChange={(upload) =>
                upload && setProducts((current) => [...current, upload])
              }
              onUploadingChange={(busy) =>
                setUploading((count) => count + (busy ? 1 : -1))
              }
              className={slotClass}
            />
          )}
        </div>

        <GenerateButton
          tall
          settings={settings}
          untimed={UNTIMED_RESOLUTIONS.includes(resolution)}
          estimate={toCredits(
            duration * MARKETING_MODEL.gpuSecondsPerSecond(resolution, true) + 0.01,
          )}
          onStarted={() => {
            setProducts([])
            setBrief("")
            router.push("/studios/marketing/generations")
          }}
        />
      </Composer>

      <div className="relative flex flex-col items-center gap-3.5">
        <h2 className="flex items-center gap-2 text-[15px]/5 font-semibold">
          <SparkleIcon
            aria-hidden="true"
            className="size-3.5 fill-primary text-primary"
          />
          Pick a format
        </h2>

        <ToggleGroup
          value={[format]}
          onValueChange={([next]) => next && setFormat(next as string)}
          spacing={3}
          aria-label="Format"
          className="grid w-full grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] items-stretch sm:grid-cols-[repeat(auto-fill,minmax(11rem,1fr))]"
        >
          {MARKETING_FORMATS.map((candidate, index) => (
            <ToggleGroupItem
              key={candidate.id}
              value={candidate.id}
              className="group/format relative h-auto min-w-0 flex-col items-start justify-end overflow-clip rounded-xl border-2 border-transparent p-3 text-left whitespace-normal aspect-3/4 aria-pressed:border-primary"
            >
              <Image
                src={formatImage(candidate.id)}
                alt=""
                fill
                priority={index === 0}
                sizes="(min-width: 1280px) 17vw, (min-width: 640px) 33vw, 50vw"
                className="object-cover"
              />
              {/* Darkens the bottom of the artwork so the name stays readable. */}
              <span className="absolute inset-x-0 bottom-0 h-[55%] bg-linear-to-b from-transparent to-background/90" />
              <span className="absolute top-2.5 right-2.5 hidden size-5.5 items-center justify-center rounded-full bg-primary text-primary-foreground group-aria-pressed/format:flex">
                <CheckIcon
                  aria-hidden="true"
                  className="size-3"
                  strokeWidth={3.5}
                />
              </span>
              <span className="relative font-heading text-base/5 font-bold uppercase group-aria-pressed/format:text-primary">
                {candidate.name}
              </span>
              <span className="relative text-xs/4 font-normal text-soft">
                {candidate.description}
              </span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
    </>
  )
}

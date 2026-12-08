import Image from "next/image"
import Link from "next/link"

import type { Preset } from "@/lib/presets"
import { cn } from "@/lib/utils"

type PresetCardProps = {
  /** A preset, or anything else shown as artwork with a name over it. */
  preset: Pick<Preset, "name" | "image">
  /** A line under the name. */
  description?: string
  selected?: boolean
  /** Renders the card as a link instead of a button. */
  href?: string
  onSelect?: () => void
  className?: string
}

export function PresetCard({
  preset,
  description,
  selected = false,
  href,
  onSelect,
  className,
}: PresetCardProps) {
  const classes = cn(
    "relative flex items-end overflow-clip rounded-[12px] border-2 border-transparent p-3 text-left outline-none transition-[filter] hover:brightness-110 focus-visible:ring-3 focus-visible:ring-ring/50",
    selected && "border-primary",
    className
  )
  const content = (
    <>
      <Image
        src={preset.image}
        alt=""
        fill
        sizes="(min-width: 1280px) 17vw, (min-width: 768px) 33vw, 50vw"
        className="object-cover"
      />
      {/* Darkens the bottom of the artwork so the name stays readable. */}
      <span className="absolute inset-x-0 bottom-0 h-[55%] bg-linear-to-b from-transparent to-background/85" />
      <span className="relative flex flex-col gap-0.5">
        <span
          className={cn(
            "font-heading text-[17px]/5 font-bold uppercase",
            selected && "text-primary"
          )}
        >
          {preset.name}
        </span>
        {description && (
          <span className="text-[13px]/4 text-soft">{description}</span>
        )}
      </span>
    </>
  )

  if (href) {
    return (
      <Link href={href} onClick={onSelect} className={classes}>
        {content}
      </Link>
    )
  }

  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={classes}
    >
      {content}
    </button>
  )
}

import Link from "next/link"

import type { Preset } from "@/lib/presets"
import { cn } from "@/lib/utils"

/** Darkens the bottom of the artwork so the preset name stays readable. */
const scrim =
  "linear-gradient(in oklab 180deg, #0B0C0E00 45%, #0B0C0ED9 100%)"

type PresetCardProps = {
  preset: Preset
  selected?: boolean
  /** Renders the card as a link instead of a button. */
  href?: string
  className?: string
}

export function PresetCard({
  preset,
  selected = false,
  href,
  className,
}: PresetCardProps) {
  const classes = cn(
    "flex items-end rounded-[12px] border-2 border-transparent bg-origin-border p-3 text-left outline-none transition-[filter,box-shadow] hover:brightness-110 focus-visible:ring-3 focus-visible:ring-ring/50",
    selected && "border-primary",
    className
  )
  const style = { backgroundImage: `${scrim}, ${preset.gradient}` }
  const name = (
    <span
      className={cn(
        "font-heading text-[17px]/5 font-bold uppercase",
        selected && "text-primary"
      )}
    >
      {preset.name}
    </span>
  )

  if (href) {
    return (
      <Link href={href} className={classes} style={style}>
        {name}
      </Link>
    )
  }

  return (
    <button
      type="button"
      aria-pressed={selected}
      className={classes}
      style={style}
    >
      {name}
    </button>
  )
}

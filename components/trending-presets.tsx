"use client"

import { PresetCard } from "@/components/preset-card"
import { trendingPresets } from "@/lib/presets"
import { selectPreset } from "@/lib/video-draft"

/** Explore's preset row: picking one opens Create Video with it selected. */
export function TrendingPresets() {
  return (
    <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-6">
      {trendingPresets.map((preset) => (
        <PresetCard
          key={preset.slug}
          preset={preset}
          href="/video"
          onSelect={() => selectPreset(preset.slug)}
          className="h-72.5"
        />
      ))}
    </div>
  )
}

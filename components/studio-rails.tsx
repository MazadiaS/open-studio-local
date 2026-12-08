"use client"

import { PresetCard } from "@/components/preset-card"
import { pickFormat, pickGenre } from "@/lib/studio-draft"
import {
  CINEMA_GENRES,
  MARKETING_FORMATS,
  formatImage,
  genreImage,
} from "@/lib/studios"

const railClass = "grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-6"

/** Explore's ad formats: picking one opens Marketing Studio with it selected. */
export function FormatRail() {
  return (
    <div className={railClass}>
      {MARKETING_FORMATS.map((format) => (
        <PresetCard
          key={format.id}
          preset={{ name: format.name, image: formatImage(format.id) }}
          description={format.description}
          href="/studios/marketing"
          onSelect={() => pickFormat(format.id)}
          className="aspect-3/4"
        />
      ))}
    </div>
  )
}

/** The genres with a look of their own: General is the absence of one. */
const genres = CINEMA_GENRES.filter((genre) => genre.direction)

/** Explore's genres: picking one opens Cinema Studio with it selected. */
export function GenreRail() {
  return (
    <div className={railClass}>
      {genres.map((genre) => (
        <PresetCard
          key={genre.id}
          preset={{ name: genre.name, image: genreImage(genre.id) }}
          href="/studios/cinema"
          onSelect={() => pickGenre(genre.id)}
          className="aspect-square"
        />
      ))}
    </div>
  )
}

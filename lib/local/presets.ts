/**
 * Genre and style presets: short text fragments that are added to what H3
 * reads, never a whole prompt. The video page adds `direction` after the
 * member's prompt; Scene Remake puts the parts into H3's structured prompt
 * (summary, subjects, soundscape, music) and the keyframe edit.
 *
 * "none" adds nothing, so a prompt without presets is sent as written.
 */

export type LookPreset = {
  id: string
  name: string
  /** One line for the pickers. */
  description: string
  /** Sentence added after a plain prompt (video page). */
  direction: string
  /** How the picture looks, for a structured prompt's summary and the keyframe edit. */
  look: string
  /** What happens to the characters (e.g. every human becomes an animal). */
  subjects?: string
  /** One character in this style, for prompts that describe a single person (motion transfer); default `look`. */
  character?: string
  /** Sound bed for H3's `overall_soundscape`. */
  soundscape?: string
  /** Score for H3's `non_diegetic_music`. */
  music?: string
}

const NONE: LookPreset = { id: "none", name: "None", description: "Leave it to the prompt", direction: "", look: "" }

export const GENRES: readonly LookPreset[] = [
  NONE,
  {
    id: "horror",
    name: "Horror",
    description: "Dread, deep shadow, something wrong",
    direction:
      "Genre: horror. Dread and unease, deep shadows and negative space, cold desaturated light, slow creeping camera.",
    look: "a horror film mood: cold desaturated light, deep shadows, uneasy negative space",
    soundscape: "low drones, distant creaks, held breath",
    music: "sparse dissonant strings and a low pulse",
  },
  {
    id: "sci-fi",
    name: "Science fiction",
    description: "Near future, clean tech, cool light",
    direction:
      "Genre: science fiction. A near-future world with sleek technology, cool blue and white light, holographic accents and a sense of scale.",
    look: "a science-fiction world: sleek technology, cool blue and white light, holographic accents",
    soundscape: "soft electronic hum, airy ventilation, distant machinery",
    music: "slow analog synth pads",
  },
  {
    id: "comedy",
    name: "Comedy",
    description: "Bright, warm, clean comic timing",
    direction:
      "Genre: comedy. Bright warm light, clean framing that lets the reactions play, lively expressive performances.",
    look: "a comedy look: bright warm light, clean framing, lively expressive performances",
    music: "light playful score",
  },
  {
    id: "drama",
    name: "Drama",
    description: "Restrained, intimate, performance first",
    direction:
      "Genre: drama. Restrained and intimate, soft natural light, the camera stays close and lets the performances breathe.",
    look: "a drama look: soft natural light, intimate framing, restrained performances",
    music: "quiet piano and strings",
  },
  {
    id: "action",
    name: "Action",
    description: "Kinetic, urgent, hard impact",
    direction:
      "Genre: action. Kinetic and urgent, high contrast, punchy motion and impact, dynamic camera.",
    look: "an action-film look: high contrast, saturated highlights, kinetic energy",
    music: "driving percussion and brass",
  },
  {
    id: "thriller",
    name: "Thriller",
    description: "Tense, cool, watchful",
    direction:
      "Genre: thriller. Tense and watchful, cool teal shadows, tight framing, every glance matters.",
    look: "a thriller look: cool teal shadows, tight framing, tension in every glance",
    music: "low ticking pulse and tense strings",
  },
  {
    id: "fantasy",
    name: "Fantasy",
    description: "Magic light, wonder, rich colour",
    direction:
      "Genre: fantasy. Enchanted golden light with drifting motes, rich saturated colour and a sense of wonder.",
    look: "a fantasy look: enchanted golden light, drifting motes, rich saturated colour",
    music: "sweeping orchestral score with choir",
  },
  {
    id: "romance",
    name: "Romance",
    description: "Soft glow, warm tones, close",
    direction:
      "Genre: romance. Soft glowing backlight, warm tones, shallow depth of field, tender close framing.",
    look: "a romance look: soft glowing backlight, warm tones, shallow depth of field",
    music: "gentle strings and acoustic guitar",
  },
  {
    id: "noir",
    name: "Film noir",
    description: "Hard contrast, pools of light, smoke",
    direction:
      "Genre: film noir. Hard black-and-white contrast, pools of light through blinds, smoke and wet streets.",
    look: "a film-noir look: hard black-and-white contrast, pools of light through blinds, smoke",
    soundscape: "rain on the windows, a distant siren",
    music: "smoky solo saxophone",
  },
  {
    id: "western",
    name: "Western",
    description: "Dust, sun, wide horizons",
    direction:
      "Genre: western. Sun-bleached dust, warm amber light, wide horizons and weathered wood.",
    look: "a western look: sun-bleached dust, warm amber light, weathered wood",
    soundscape: "dry wind, creaking wood, distant hooves",
    music: "lonely twangy guitar",
  },
  {
    id: "documentary",
    name: "Documentary",
    description: "Observed, natural light, real",
    direction:
      "Genre: documentary. Observational handheld camera, natural available light, unposed real moments.",
    look: "a documentary look: natural available light, observational framing, unposed moments",
    music: "N/A",
  },
]

export const STYLES: readonly LookPreset[] = [
  NONE,
  {
    id: "cinematic",
    name: "Cinematic live-action",
    description: "Photoreal film, anamorphic, graded",
    direction:
      "Style: cinematic live-action film, photorealistic, shot on 35 mm with anamorphic lenses, shallow depth of field, natural skin and fabric texture, subtle film grain and a professional colour grade.",
    look: "photorealistic cinematic live-action film, 35 mm anamorphic lenses, shallow depth of field, subtle film grain, professional colour grade",
  },
  {
    id: "animal",
    name: "Animal version",
    description: "Every human becomes an anthropomorphic animal",
    direction:
      "Style: animal version. Every human is an anthropomorphic animal, a fitting species for each character, with animal heads, fur and paws, standing and acting like a person in the same clothes, pose and role. No humans appear.",
    look: "the same scene with every human recast as an anthropomorphic animal, detailed fur, expressive animal faces",
    subjects:
      "Every human character is an anthropomorphic animal of a fitting species, with animal head, fur and paws, wearing the same clothes and keeping the same pose and role. No humans appear.",
    character: "an anthropomorphic animal with detailed fur and an expressive animal face, standing and acting like a person",
  },
  {
    id: "3d-animated",
    name: "3D animated feature",
    description: "Modern feature animation look",
    direction:
      "Style: high-quality 3D animated feature film, stylised characters with expressive faces, soft global illumination and rich colour.",
    look: "a high-quality 3D animated feature film, stylised expressive characters, soft global illumination, rich colour",
  },
  {
    id: "anime",
    name: "Anime",
    description: "Hand-drawn Japanese animation",
    direction:
      "Style: hand-drawn anime, clean line art, cel shading, painted backgrounds and expressive eyes.",
    look: "hand-drawn anime, clean line art, cel shading, painted backgrounds",
  },
  {
    id: "claymation",
    name: "Stop-motion / claymation",
    description: "Clay figures, tiny handmade sets",
    direction:
      "Style: stop-motion claymation, handmade clay figures with fingerprints in the clay, miniature sets, slightly stepped motion.",
    look: "stop-motion claymation, handmade clay figures, miniature sets, slightly stepped motion",
  },
  {
    id: "vintage-70s",
    name: "Vintage 1970s film",
    description: "Warm grain, faded colour, zooms",
    direction:
      "Style: 1970s 16 mm film, warm faded colour, heavy grain, soft halation and slow zooms.",
    look: "1970s 16 mm film, warm faded colour, heavy grain, soft halation",
  },
  {
    id: "found-footage",
    name: "Found footage / handheld",
    description: "Shaky camcorder, raw, in the moment",
    direction:
      "Style: found footage, shaky handheld camcorder, autofocus hunting, raw available light, timestamp-free.",
    look: "found footage from a shaky handheld camcorder, raw available light",
  },
]

export const DEFAULT_LOOK = NONE.id

export function getGenre(id: unknown) {
  return GENRES.find((genre) => genre.id === id)
}

export function getStyle(id: unknown) {
  return STYLES.find((style) => style.id === id)
}

/** What the genre and style add after a plain prompt (empty for none + none). */
export function lookDirection(genreId: string | undefined, styleId: string | undefined) {
  return [getStyle(styleId)?.direction, getGenre(genreId)?.direction]
    .filter((text): text is string => Boolean(text))
    .join(" ")
}

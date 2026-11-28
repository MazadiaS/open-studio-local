export type Preset = {
  slug: string
  name: string
  /** Placeholder artwork until presets have real thumbnails. */
  gradient: string
}

export const presets: Preset[] = [
  {
    slug: "general",
    name: "General",
    gradient:
      "linear-gradient(in oklab 160deg, #5A6B7C 0%, #2B3742 35%, #8A6A4E 70%, #1A1D22 100%)",
  },
  {
    slug: "dolly-zoom",
    name: "Dolly Zoom",
    gradient:
      "linear-gradient(in oklab 200deg, #F4D9C6 0%, #C7836B 40%, #5A2E3A 100%)",
  },
  {
    slug: "neon-city",
    name: "Neon City",
    gradient:
      "linear-gradient(in oklab 150deg, #2A0B4A 0%, #D9267A 45%, #1FB6D9 100%)",
  },
  {
    slug: "crash-zoom",
    name: "Crash Zoom",
    gradient:
      "linear-gradient(in oklab 170deg, #B9C7D6 0%, #5E7A99 45%, #1B2A3D 100%)",
  },
  {
    slug: "fpv-drone",
    name: "FPV Drone",
    gradient:
      "linear-gradient(in oklab 190deg, #9AD0F0 0%, #E9C98A 50%, #6B8A4A 100%)",
  },
  {
    slug: "in-the-dark",
    name: "In the Dark",
    gradient:
      "linear-gradient(in oklab 160deg, #1A1C22 0%, #3A3F4A 50%, #E8E2CF 130%)",
  },
  {
    slug: "bullet-time",
    name: "Bullet Time",
    gradient:
      "linear-gradient(in oklab 140deg, #0E3B2E 0%, #2FA36B 50%, #D8F0B0 100%)",
  },
  {
    slug: "360-orbit",
    name: "360 Orbit",
    gradient:
      "linear-gradient(in oklab 210deg, #F2B631 0%, #D9502B 50%, #3A1220 100%)",
  },
  {
    slug: "cgi-breakdown",
    name: "CGI Breakdown",
    gradient:
      "linear-gradient(in oklab 175deg, #D7DCE2 0%, #8A93A0 50%, #2C3038 100%)",
  },
  {
    slug: "handheld",
    name: "Handheld",
    gradient:
      "linear-gradient(in oklab 155deg, #3B2A5C 0%, #8E6AC8 50%, #F0C8E0 100%)",
  },
  {
    slug: "whip-pan",
    name: "Whip Pan",
    gradient:
      "linear-gradient(in oklab 165deg, #E8D5B0 0%, #B58A52 50%, #3B2A1C 100%)",
  },
  {
    slug: "low-angle",
    name: "Low Angle",
    gradient:
      "linear-gradient(in oklab 195deg, #12324A 0%, #2C7DA0 50%, #A8DADC 100%)",
  },
  {
    slug: "timelapse",
    name: "Timelapse",
    gradient:
      "linear-gradient(in oklab 150deg, #4A0E1F 0%, #C7354E 50%, #F4A261 100%)",
  },
  {
    slug: "macro",
    name: "Macro",
    gradient:
      "linear-gradient(in oklab 170deg, #20242B 0%, #4B5563 50%, #9CA3AF 100%)",
  },
  {
    slug: "tracking",
    name: "Tracking",
    gradient:
      "linear-gradient(in oklab 200deg, #F6E7A1 0%, #7FB069 50%, #1F3A2B 100%)",
  },
]

const trendingSlugs = [
  "dolly-zoom",
  "neon-city",
  "fpv-drone",
  "bullet-time",
  "360-orbit",
  "handheld",
]

export const trendingPresets = trendingSlugs.map(
  (slug) => presets.find((preset) => preset.slug === slug)!
)

export const selectedPreset = presets[0]

export const models = [
  { id: "aurora-2", name: "Aurora 2.0", isNew: true },
  { id: "aurora-2-turbo", name: "Aurora 2.0 Turbo", isNew: true },
  { id: "drift-1.5-fast", name: "Drift 1.5 Fast", isNew: false },
  { id: "drift-1.5", name: "Drift 1.5", isNew: false },
  { id: "lumen-pro", name: "Lumen Pro", isNew: false },
]

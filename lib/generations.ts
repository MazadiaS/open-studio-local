export type Generation = {
  id: string
  author: string
  prompt: string
  model: string
  preset: string
  resolution: string
  duration: string
  aspectRatio: string
  createdAt: string
  /** Placeholder artwork until generations have real video. */
  gradient: string
}

/** Finished generations shown in the history feed. */
export const generations: Generation[] = [
  {
    id: "sailboat-sunset",
    author: "mayaokafor",
    prompt:
      "A lone sailboat drifts across a still bay at sunset, the sky fading from apricot to deep indigo. Slow aerial pull-back, soft haze on the horizon.",
    model: "Drift 1.5",
    preset: "General",
    resolution: "720p",
    duration: "7.0s",
    aspectRatio: "16:9",
    createdAt: "Nov 26, 2026",
    gradient:
      "linear-gradient(in oklab 180deg, #F0B98A 0%, #D9705A 28%, #6A3F6E 55%, #1C2748 80%, #0D1326 100%)",
  },
]

/** The generation that is still rendering at the top of the feed. */
export const pendingGeneration = {
  model: "Aurora 2.0",
  resolution: "1080p",
  duration: "8.0s",
  aspectRatio: "16:9",
  progress: 42,
}

export function getGeneration(id: string) {
  return generations.find((generation) => generation.id === id)
}

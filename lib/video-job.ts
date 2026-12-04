import type { VideoSettings } from "@/lib/video-model"

/** A generation as the browser sees it, served by `/api/video`. */
export type VideoJob = VideoSettings & {
  id: string
  createdAt: number
  status: "pending" | "completed" | "error"
  /** Permanent link to the stored video, set once the job has completed. */
  videoUrl?: string
  error?: string
  /** While pending: the `generate-video` Trigger.dev run doing the work… */
  runId?: string
  /** …and a token that lets this browser read that run, and nothing else. */
  publicAccessToken?: string
}

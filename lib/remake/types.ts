/**
 * Scene Remake: one project = one folder under data/remakes/<id>/ with a
 * project.json the app owns (the Python helper only writes its own outputs,
 * e.g. analysis.json, which the app then reads in). Shared by the server and
 * the editor page.
 */

export type Crop = { w: number; h: number; x: number; y: number }

/** One render or keyframe made for a shot. Files are relative to the project folder. */
export type Take = {
  file: string
  seed: number
  prompt: string
  at: number
  width?: number
  height?: number
  /** H3 length in frames (17k+5) and what that is in seconds. */
  frames?: number
  seconds?: number
  /** What made it: Qwen keyframe, H3 re-animate, Wan2.2-Animate motion transfer, or the original kept as is. */
  source?: "qwen" | "original" | "h3" | "h3-1080p" | "wan"
}

export type Shot = {
  index: number
  /** Seconds inside the trimmed clip. */
  start: number
  end: number
  seconds: number
  /** Frame index of the first frame in the trimmed clip, and whether a cut starts it. */
  frame: number
  cut: boolean
  /** A long shot cut into parts so each part fits one H3 clip (not a real cut). */
  split: boolean
  /** First frame, cropped to the picture area. */
  image: string
  /** What the camera sees, in the member's words; goes into the render prompt. */
  description: string
  /** Character ids that are in this shot (only these are described to H3). */
  characters: string[]
  keyframe?: Take
  render?: Take
  /** A render submitted to ComfyUI and not finished yet (resumed after a restart). */
  pending?: { promptIds: string[]; seed: number; prompt: string; size: RemakeSize; frames: number }
}

export type Line = {
  id: string
  start: number
  end: number
  text: string
  /** Character id; null or missing = not assigned (sent as an unnamed voice). */
  speaker?: string | null
}

export type Character = {
  id: string
  /** Who it is in the original, e.g. "the man in the red checked shirt". */
  original: string
  /** The replacement, e.g. "Captain Fennick". */
  name: string
  /** What the replacement looks like: colours, build, clothes. Not a species name alone. */
  look: string
  /** How they speak, e.g. "a dry, sarcastic voice". */
  voice: string
  /** Reference images (refs/<file>), 0-3. */
  refs: string[]
}

export type RemakeSize = "source" | "1080p"
export type RemakeEngine = "reanimate" | "motion"

export const TASK_ACTIONS = ["download", "trim", "analyze", "keyframe", "render", "assemble"] as const
export type TaskAction = (typeof TASK_ACTIONS)[number]

export type Task = {
  id: string
  action: TaskAction
  /** Shot index for one-shot keyframe/render tasks; missing = every shot that needs it. */
  shot?: number
  /** Re-roll: make a new take even if one exists. */
  reroll?: boolean
  url?: string
  /** Analyze: scene-change threshold (0.3) and whether to transcribe (needs ~2.3 GB RAM). */
  threshold?: number
  transcript?: boolean
  /** Running task: the member asked to stop it after the current shot. */
  cancelRequested?: boolean
  status: "queued" | "running" | "done" | "error" | "cancelled"
  /** What it is doing now (live, not stored). */
  step?: string
  error?: string
  createdAt: number
  startedAt?: number
  endedAt?: number
}

export type Remake = {
  id: string
  title: string
  createdAt: number
  updatedAt: number
  source?: {
    kind: "upload" | "url"
    url?: string
    title?: string
    name?: string
    file: string
    duration: number
    width: number
    height: number
    fps: number
    hasAudio: boolean
  }
  /** The part to remake, in seconds of the source. */
  trim: { start: number; end: number }
  trimmed?: { file: string; start: number; end: number; duration: number; width: number; height: number; fps: number }
  analysis?: {
    width: number
    height: number
    fps: number
    duration: number
    crop: Crop
    threshold: number
    minShot: number
    maxShot: number
    rawCuts: { frame: number; time: number }[]
    timing: Record<string, number>
    speech: { model: string; language: string; seconds: number } | null
  }
  /** Scene in one sentence for the render prompt's summary ("at the front door of a mansion ..."). */
  scene: string
  shots: Shot[]
  lines: Line[]
  characters: Character[]
  /** Replacements are fictional/animated characters or people who agreed. Required before keyframes. */
  consent: boolean
  genre: string
  style: string
  engine: RemakeEngine
  size: RemakeSize
  /** Assemble: put the original black bars back around the picture. */
  bars: boolean
  output?: {
    file: string
    side: string
    at: number
    width: number
    height: number
    seconds: number
    missing: number[]
  }
  tasks: Task[]
}

/** The project as the editor gets it: plus where the queue stands. */
export type RemakeView = Remake & {
  /** Tasks of other projects ahead of this one's first queued task. */
  queueAhead: number
  /** Is the H3 latent upscaler (needed for 1080p) installed in ComfyUI? */
  upscaler?: boolean
  /** Motion transfer (Wan2.2-Animate): installed when nothing is missing. */
  motion?: { installed: boolean; missing: string[] }
}

export type RemakeSummary = Pick<Remake, "id" | "title" | "createdAt" | "updatedAt"> & {
  thumbnail?: string
  shots: number
  done: boolean
  busy: boolean
}

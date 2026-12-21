/**
 * Recast: video-to-video on this PC. One project = one folder under
 * data/recasts/<id>/ with a project.json the app owns, plus the media the
 * steps make. Shared by the server and the editor page.
 */

export const REF_KINDS = ["character", "outfit", "object", "location", "style"] as const
export type RefKind = (typeof REF_KINDS)[number]

/** A reference picture in the project's library (refs/<file>). */
export type Ref = { id: string; file: string; name: string; kind: RefKind; at: number }

/** Pixels of first.png (the working size). */
export type Point = { x: number; y: number }

export const TARGET_KINDS = ["character", "outfit", "object", "location"] as const
export type TargetKind = (typeof TARGET_KINDS)[number]

export type TargetEngine = "vace" | "animate"

/** The tracked mask of a target, made from the points it records (stale once the points change). */
export type TargetMask = { file: string; overlay: string; at: number; points: Point[]; negative: Point[]; frames: number }

/** One thing to swap: picked on the first frame, tracked through the clip, repainted from its references. */
export type Target = {
  id: string
  label: string
  /** location: the points pick what to KEEP (people); everything else is repainted. */
  kind: TargetKind
  points: Point[]
  negative: Point[]
  /** 1+ refs; several become one reference sheet (side by side on white). */
  refIds: string[]
  /** What it becomes, e.g. "a long deep-red velvet robe with gold embroidery". */
  prompt: string
  /** animate (Wan2.2-Animate, body + face) only for kind character on a person. */
  engine: TargetEngine
  mask?: TargetMask
}

export type Mode = "restyle" | "swap" | "auto"
export type Resolution = "480p" | "720p" | "1080p"
export type Structure = "strict" | "loose"

/** What a run was queued with (the project may change while it waits). */
export type RunSettings = {
  prompt: string
  style: string
  styleRef?: string
  scene: string
  structure: Structure
  /** Restyle: character refs put into the keyframe (a sheet when several). */
  cast: string[]
  /** Swap: the targets in pass order (without their masks; the worker reads the current mask). */
  targets: Omit<Target, "mask">[]
  /** Every reference picture the run may use, as they were when it was queued. */
  refs: Ref[]
}

export type RunStatus = "queued" | "running" | "done" | "error" | "cancelled"

/** A ComfyUI prompt this app submitted and has not collected yet (followed again after a restart). */
export type Pending = { promptId: string; kind: string; pass: number; window: number }

export type Run = {
  id: string
  seed: number
  mode: Mode
  resolution: Resolution
  status: RunStatus
  createdAt: number
  startedAt?: number
  endedAt?: number
  /** The keyframe it used (runs/<id>/keyframe.png), restyle and auto. */
  keyframe?: string
  /** Windows per pass. */
  windows: number
  /** Passes (swap: one per target; restyle/auto: 1). */
  passes: number
  /** Where it is (1-based), while running. */
  pass?: number
  window?: number
  pending?: Pending
  output?: { file: string; compare: string; width: number; height: number; seconds: number; frames: number }
  /** Seconds per stage. */
  timings?: Record<string, number>
  error?: string
  settings: RunSettings
}

export const TASK_ACTIONS = ["prepare", "mask", "keyframe", "generate"] as const
export type TaskAction = (typeof TASK_ACTIONS)[number]

export type Task = {
  id: string
  action: TaskAction
  /** mask: the target to track. */
  targetId?: string
  /** generate: the run it makes. */
  runId?: string
  status: "queued" | "running" | "done" | "error" | "cancelled"
  /** Running task: the member asked to stop it (after the current window, or now if ComfyUI has not started it). */
  cancelRequested?: boolean
  /** mask / keyframe: the ComfyUI prompt submitted for it (followed again after a restart). */
  pending?: { promptId: string }
  /** How often an app restart picked it up again (it gives up after a few). */
  restarts?: number
  /** What it is doing now (live, not stored). */
  step?: string
  error?: string
  createdAt: number
  startedAt?: number
  endedAt?: number
}

export type Recast = {
  id: string
  title: string
  createdAt: number
  updatedAt: number
  source?: {
    file: string
    name: string
    duration: number
    width: number
    height: number
    fps: number
    hasAudio: boolean
    codec: string
  }
  /** The part to recast, in seconds of the source (4-30 s). */
  trim: { start: number; end: number }
  /** The prepared clip: 16 fps, working size, no sound. */
  work?: { file: string; width: number; height: number; fps: 16; frames: number; seconds: number; start: number; end: number }
  /** The trimmed source sound (audio.m4a), if the source has sound. */
  audio?: string
  /** Frame 0 of the working clip (first.png): where targets are picked. */
  first?: string
  mode: Mode
  prompt: string
  /** Style preset id or "". */
  style: string
  /** A style reference picture (ref id) used instead of / with the preset. */
  styleRef?: string
  /** Scene preset id or "". */
  scene: string
  structure: Structure
  resolution: Resolution
  /** 1-4 runs with different seeds. */
  versions: number
  refs: Ref[]
  /** Restyle: character refs to put in (up to 4, one sheet). */
  cast: string[]
  targets: Target[]
  /** Restyle keyframe (Qwen-Image-Edit on the first frame, or uploaded). */
  keyframe?: { file: string; seed: number; prompt: string; at: number; source: "qwen" | "upload" }
  /** The clip may be used and the replacements are fictional characters or people who agreed. */
  consent: boolean
  runs: Run[]
  tasks: Task[]
}

/** The project as the editor gets it: plus where the queue stands. */
export type RecastView = Recast & {
  /** Tasks of other projects ahead of this one's first queued task. */
  queueAhead: number
  /** Model files / custom nodes missing on the :8190 ComfyUI, per engine (empty = installed). */
  missing: { vace: string[]; upscale: string[]; animate: string[] }
}

export type RecastSummary = Pick<Recast, "id" | "title" | "createdAt" | "updatedAt" | "mode"> & {
  thumbnail?: string
  runs: number
  done: number
  busy: boolean
}

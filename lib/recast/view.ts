import { recastMissing } from "@/lib/recast/models"
import { getScenePreset, getStylePreset } from "@/lib/recast/presets"
import { MAX_SECONDS, MIN_SECONDS } from "@/lib/recast/sizes"
import { TARGET_KINDS, type Point, type Recast, type RecastView, type Target, type TargetKind } from "@/lib/recast/types"
import { queuePosition, taskStep } from "@/lib/recast/worker"

/**
 * What the editor sends back (PATCH) and how it is checked: only the fields
 * the member edits, with limits; ids must point at things that exist.
 */

/** The project with live task steps, the queue position and what is installed, for the editor. */
export async function viewOf(project: Recast): Promise<RecastView> {
  return {
    ...project,
    tasks: project.tasks.map((task) => ({ ...task, step: taskStep(task.id) })),
    queueAhead: await queuePosition(project.id),
    missing: await recastMissing(),
  }
}

export const MAX_TARGETS = 6
export const MAX_POINTS = 12
export const MAX_TARGET_REFS = 4
export const MAX_CAST = 4

const text = (value: unknown, max: number) => (typeof value === "string" ? value.slice(0, max) : undefined)

const number = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : undefined)

const TARGET_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/

function points(value: unknown, size: { width: number; height: number } | undefined): Point[] | string {
  if (value === undefined) return []
  if (!Array.isArray(value) || value.length > MAX_POINTS) return `Up to ${MAX_POINTS} points per list.`
  const list: Point[] = []
  for (const raw of value as { x?: unknown; y?: unknown }[]) {
    const x = number(raw?.x)
    const y = number(raw?.y)
    if (x === undefined || y === undefined) return "Bad point."
    if (x < 0 || y < 0 || (size && (x >= size.width || y >= size.height))) return "Points must be on the first frame."
    list.push({ x: Math.round(x), y: Math.round(y) })
  }
  return list
}

/** Applies an edit from the editor to the project; returns an error message when it is refused. */
export function applyEdit(project: Recast, body: Record<string, unknown>): string | undefined {
  const refIds = new Set(project.refs.map((ref) => ref.id))
  if (body.title !== undefined) project.title = text(body.title, 120)?.trim() || project.title
  if (body.prompt !== undefined) project.prompt = text(body.prompt, 1000) ?? project.prompt
  if (body.consent !== undefined) project.consent = body.consent === true
  if (body.mode !== undefined) {
    if (body.mode !== "restyle" && body.mode !== "swap" && body.mode !== "auto") return "Unknown mode."
    project.mode = body.mode
  }
  if (body.style !== undefined) {
    if (body.style !== "" && !getStylePreset(String(body.style))) return "Unknown style."
    project.style = String(body.style)
  }
  if (body.styleRef !== undefined) {
    if (body.styleRef === null || body.styleRef === "") project.styleRef = undefined
    else if (typeof body.styleRef !== "string" || !refIds.has(body.styleRef)) return "Pick a style picture from the references."
    else project.styleRef = body.styleRef
  }
  if (body.scene !== undefined) {
    if (body.scene !== "" && !getScenePreset(String(body.scene))) return "Unknown scene."
    project.scene = String(body.scene)
  }
  if (body.structure !== undefined) {
    if (body.structure !== "strict" && body.structure !== "loose") return "Unknown structure."
    project.structure = body.structure
  }
  if (body.resolution !== undefined) {
    if (body.resolution !== "480p" && body.resolution !== "720p" && body.resolution !== "1080p") return "Unknown resolution."
    project.resolution = body.resolution
  }
  if (body.versions !== undefined) {
    const versions = number(body.versions)
    if (versions === undefined || !Number.isInteger(versions) || versions < 1 || versions > 4) return "Versions: 1 to 4."
    project.versions = versions
  }
  if (body.trim !== undefined) {
    const trim = body.trim as { start?: unknown; end?: unknown }
    const start = number(trim?.start)
    const end = number(trim?.end)
    if (start === undefined || end === undefined || start < 0 || end <= start) return "Trim: start must be before end."
    const length = end - start
    if (length < MIN_SECONDS - 0.001 || length > MAX_SECONDS + 0.001) {
      return `The part to recast must be ${MIN_SECONDS}-${MAX_SECONDS} s long (this is ${length.toFixed(2)} s).`
    }
    if (project.source && end > project.source.duration + 0.05) return "The trim ends after the clip does."
    project.trim = { start: Math.round(start * 1000) / 1000, end: Math.round(end * 1000) / 1000 }
  }
  if (body.cast !== undefined) {
    if (!Array.isArray(body.cast) || body.cast.length > MAX_CAST) return `Up to ${MAX_CAST} characters to put in.`
    if (body.cast.some((id) => typeof id !== "string" || !refIds.has(id))) return "Pick characters from the references."
    project.cast = [...new Set(body.cast as string[])]
  }
  if (body.targets !== undefined) {
    if (!Array.isArray(body.targets) || body.targets.length > MAX_TARGETS) return `Up to ${MAX_TARGETS} targets.`
    const size = project.work ? { width: project.work.width, height: project.work.height } : undefined
    const targets: Target[] = []
    const seen = new Set<string>()
    for (const raw of body.targets as Record<string, unknown>[]) {
      const id = text(raw?.id, 40)
      if (!id || !TARGET_ID.test(id) || seen.has(id)) return "Bad target id."
      seen.add(id)
      if (!TARGET_KINDS.includes(raw.kind as TargetKind)) return "Unknown target kind."
      const kind = raw.kind as TargetKind
      const positive = points(raw.points, size)
      if (typeof positive === "string") return positive
      const negative = points(raw.negative, size)
      if (typeof negative === "string") return negative
      const refs = Array.isArray(raw.refIds) ? raw.refIds : []
      if (refs.length > MAX_TARGET_REFS) return `Up to ${MAX_TARGET_REFS} reference pictures per target.`
      if (refs.some((ref) => typeof ref !== "string" || !refIds.has(ref))) return "Pick the target's pictures from the references."
      const engine = raw.engine === "animate" ? "animate" : "vace"
      if (engine === "animate" && kind !== "character") return "Body + face works for characters only."
      const previous = project.targets.find((target) => target.id === id)
      targets.push({
        id,
        label: text(raw.label, 80)?.trim() ?? "",
        kind,
        points: positive,
        negative,
        refIds: [...new Set(refs as string[])],
        prompt: text(raw.prompt, 600) ?? "",
        engine,
        // The mask stays with the target; it shows as stale once the points differ from the ones it was made with.
        ...(previous?.mask ? { mask: previous.mask } : {}),
      })
    }
    project.targets = targets
  }
  return undefined
}

/** A reference was deleted: nothing may point at it any more. */
export function forgetRef(project: Recast, refId: string) {
  project.refs = project.refs.filter((ref) => ref.id !== refId)
  project.cast = project.cast.filter((id) => id !== refId)
  if (project.styleRef === refId) project.styleRef = undefined
  for (const target of project.targets) target.refIds = target.refIds.filter((id) => id !== refId)
}

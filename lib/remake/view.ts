import { latentUpscaler } from "@/lib/local/quality"
import { wanAnimateMissing } from "@/lib/local/wan-animate"
import { getGenre, getStyle } from "@/lib/local/presets"
import { queuePosition, taskStep } from "@/lib/remake/worker"
import type { Character, Line, Remake, RemakeView, Shot } from "@/lib/remake/types"

/**
 * What the editor sends back (PATCH) and how it is checked: only the fields
 * the member edits, with limits; ids must point at things that exist.
 */

/** The project with live task steps and the queue position, for the editor. */
export async function viewOf(project: Remake): Promise<RemakeView> {
  const missing = await wanAnimateMissing()
  return {
    ...project,
    tasks: project.tasks.map((task) => ({ ...task, step: taskStep(task.id) })),
    queueAhead: await queuePosition(project.id),
    upscaler: Boolean(await latentUpscaler().catch(() => undefined)),
    motion: { installed: missing.length === 0, missing },
  }
}

const text = (value: unknown, max: number) =>
  typeof value === "string" ? value.slice(0, max) : undefined

const number = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) ? value : undefined

/**
 * Applies an edit from the editor to the project; returns an error message when it is refused.
 * `motionInstalled`: whether Wan2.2-Animate is on disk (wanAnimateMissing() is empty).
 */
export function applyEdit(
  project: Remake,
  body: Record<string, unknown>,
  { motionInstalled }: { motionInstalled: boolean }
): string | undefined {
  if (body.title !== undefined) project.title = text(body.title, 120)?.trim() || project.title
  if (body.scene !== undefined) project.scene = text(body.scene, 600) ?? project.scene
  if (body.consent !== undefined) project.consent = body.consent === true
  if (body.bars !== undefined) project.bars = body.bars === true
  if (body.genre !== undefined) {
    if (!getGenre(body.genre)) return "Unknown genre."
    project.genre = body.genre as string
  }
  if (body.style !== undefined) {
    if (!getStyle(body.style)) return "Unknown style."
    project.style = body.style as string
  }
  if (body.size !== undefined) {
    if (body.size !== "source" && body.size !== "1080p") return "Unknown size."
    project.size = body.size
  }
  if (body.engine !== undefined) {
    if (body.engine !== "reanimate" && body.engine !== "motion") return "Unknown engine."
    if (body.engine === "motion" && !motionInstalled) {
      return "Motion transfer needs Wan2.2-Animate, which is not installed in the :8190 ComfyUI."
    }
    project.engine = body.engine
  }
  if (body.trim !== undefined) {
    const trim = body.trim as { start?: unknown; end?: unknown }
    const start = number(trim?.start)
    const end = number(trim?.end)
    if (start === undefined || end === undefined || start < 0 || end <= start) return "Trim: start must be before end."
    const duration = project.source?.duration ?? Infinity
    project.trim = { start: Math.min(start, duration), end: Math.min(end, duration) }
  }
  if (body.characters !== undefined) {
    if (!Array.isArray(body.characters) || body.characters.length > 12) return "Up to 12 characters."
    const characters: Character[] = []
    for (const raw of body.characters as Record<string, unknown>[]) {
      const id = text(raw?.id, 40)
      if (!id || !/^[A-Za-z0-9_-]+$/.test(id)) return "Bad character id."
      const refs = Array.isArray(raw.refs) ? raw.refs.filter((ref): ref is string => typeof ref === "string") : []
      if (refs.length > 3 || refs.some((ref) => !/^refs\/[A-Za-z0-9][A-Za-z0-9._-]*$/.test(ref))) {
        return "Up to 3 reference pictures per character."
      }
      characters.push({
        id,
        original: text(raw.original, 300) ?? "",
        name: text(raw.name, 120) ?? "",
        look: text(raw.look, 800) ?? "",
        voice: text(raw.voice, 200) ?? "",
        refs,
      })
    }
    project.characters = characters
    // A removed character leaves no shot or line pointing at it.
    const ids = new Set(characters.map((character) => character.id))
    for (const shot of project.shots) shot.characters = shot.characters.filter((id) => ids.has(id))
    for (const line of project.lines) if (line.speaker && !ids.has(line.speaker)) line.speaker = null
  }
  if (body.shots !== undefined) {
    if (!Array.isArray(body.shots)) return "Bad shots."
    const ids = new Set(project.characters.map((character) => character.id))
    for (const raw of body.shots as Partial<Shot>[]) {
      const shot = project.shots[Number(raw?.index)]
      if (!shot) continue
      if (raw.description !== undefined) shot.description = text(raw.description, 600) ?? shot.description
      if (Array.isArray(raw.characters)) shot.characters = raw.characters.filter((id) => ids.has(id))
    }
  }
  if (body.lines !== undefined) {
    if (!Array.isArray(body.lines)) return "Bad lines."
    const ids = new Set(project.characters.map((character) => character.id))
    for (const raw of body.lines as Partial<Line>[]) {
      const line = project.lines.find((candidate) => candidate.id === raw?.id)
      if (!line) continue
      if (raw.text !== undefined) line.text = text(raw.text, 500) ?? line.text
      if (raw.speaker !== undefined) line.speaker = raw.speaker && ids.has(raw.speaker) ? raw.speaker : null
    }
  }
  return undefined
}

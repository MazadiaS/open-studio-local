import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises"
import path from "node:path"

import { dataDir } from "@/lib/local/paths"
import type { Recast, RecastSummary } from "@/lib/recast/types"

/**
 * Recast projects on disk: data/recasts/<uuid>/project.json plus the media the
 * steps make (source.<ext>, work.mp4, audio.m4a, first.png, refs/, masks/,
 * keyframes/, runs/<run>/). The app process is the only writer of
 * project.json; writes for one project are queued one after the other and
 * land atomically (temp file + rename). Same design as Scene Remake's store.
 */

export function recastsRoot() {
  return path.join(dataDir(), "recasts")
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

export function isRecastId(id: string) {
  return UUID.test(id)
}

export function projectDir(id: string) {
  if (!isRecastId(id)) throw new Error("Unknown recast.")
  return path.join(recastsRoot(), id)
}

export const SOURCE_EXTENSIONS = ["mp4", "mov", "webm", "mkv"] as const

/**
 * The files of a project the app serves and the steps read: the fixed media
 * names and plain file names inside the step folders (runs/<run id>/<name>).
 * Anything else is refused.
 */
const FILE =
  /^(source\.(mp4|mov|webm|mkv)|work\.mp4|audio\.m4a|first\.png|(refs|masks|keyframes)\/[A-Za-z0-9][A-Za-z0-9._-]*|runs\/[0-9a-f-]{36}\/[A-Za-z0-9][A-Za-z0-9._-]*)$/

export function isProjectFile(relative: string) {
  return FILE.test(relative) && !relative.includes("..")
}

export function projectFile(id: string, relative: string) {
  if (!isProjectFile(relative)) throw new Error("Invalid file.")
  return path.join(projectDir(id), relative)
}

function blank(id: string, title: string): Recast {
  const now = Date.now()
  return {
    id,
    title,
    createdAt: now,
    updatedAt: now,
    trim: { start: 0, end: 10 },
    mode: "restyle",
    prompt: "",
    style: "claymation",
    scene: "",
    structure: "strict",
    resolution: "480p",
    versions: 1,
    refs: [],
    cast: [],
    targets: [],
    consent: false,
    runs: [],
    tasks: [],
  }
}

export async function createProject(title: string) {
  const id = crypto.randomUUID()
  await mkdir(projectDir(id), { recursive: true })
  const project = blank(id, title.trim().slice(0, 120) || "Untitled recast")
  await write(project)
  return project
}

export async function readProject(id: string): Promise<Recast | undefined> {
  try {
    return JSON.parse(await readFile(path.join(projectDir(id), "project.json"), "utf8")) as Recast
  } catch {
    return undefined
  }
}

async function write(project: Recast) {
  const file = path.join(projectDir(project.id), "project.json")
  const temp = `${file}.${process.pid}.tmp`
  await writeFile(temp, JSON.stringify(project, null, 1))
  await rename(temp, file)
}

const globalForLocks = globalThis as { __recastLocks?: Map<string, Promise<unknown>> }
const locks = (globalForLocks.__recastLocks ??= new Map())

/**
 * Changes a project: `change` gets the current state and edits it in place
 * (or returns a replacement). Calls for one project run one at a time.
 */
export function updateProject(
  id: string,
  change: (project: Recast) => void | Recast | Promise<void | Recast>
): Promise<Recast> {
  const previous = locks.get(id) ?? Promise.resolve()
  const next = previous
    .catch(() => undefined)
    .then(async () => {
      const current = await readProject(id)
      if (!current) throw new Error("This recast no longer exists.")
      const result = (await change(current)) ?? current
      result.updatedAt = Date.now()
      await write(result)
      return result
    })
  locks.set(id, next)
  void next
    .finally(() => {
      if (locks.get(id) === next) locks.delete(id)
    })
    .catch(() => undefined)
  return next
}

export async function listProjects(): Promise<Recast[]> {
  const entries = await readdir(recastsRoot(), { withFileTypes: true }).catch(() => [])
  const projects: Recast[] = []
  for (const entry of entries) {
    if (!entry.isDirectory() || !isRecastId(entry.name)) continue
    const project = await readProject(entry.name)
    if (project) projects.push(project)
  }
  return projects.sort((a, b) => b.createdAt - a.createdAt)
}

export function summarize(project: Recast): RecastSummary {
  const done = project.runs.filter((run) => run.status === "done")
  return {
    id: project.id,
    title: project.title,
    mode: project.mode,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
    thumbnail: project.keyframe?.file ?? project.first,
    runs: project.runs.length,
    done: done.length,
    busy: project.tasks.some((task) => task.status === "queued" || task.status === "running"),
  }
}

export async function deleteProject(id: string) {
  await rm(projectDir(id), { recursive: true, force: true })
}

/** Removes project files (refused names are skipped). */
export async function removeFiles(id: string, relatives: string[]) {
  for (const relative of relatives) {
    if (!isProjectFile(relative)) continue
    await rm(projectFile(id, relative), { force: true }).catch(() => undefined)
  }
}

export async function fileExists(id: string, relative: string) {
  if (!isProjectFile(relative)) return false
  return (await stat(projectFile(id, relative)).catch(() => null))?.isFile() ?? false
}

/** A run's folder (runs/<run id>). */
export function runDir(id: string, runId: string) {
  if (!isRecastId(runId)) throw new Error("Unknown run.")
  return path.join(projectDir(id), "runs", runId)
}

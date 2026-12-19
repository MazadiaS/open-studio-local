import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises"
import path from "node:path"

import { DEFAULT_LOOK } from "@/lib/local/presets"
import { dataDir } from "@/lib/local/paths"
import type { Remake, RemakeSummary } from "@/lib/remake/types"

/**
 * Scene Remake projects on disk: data/remakes/<uuid>/project.json plus the
 * media the steps make (source.mp4, trim.mp4, shots/, refs/, keyframes/,
 * guides/, renders/, remake.mp4, side_by_side.mp4). The app process is the
 * only writer of project.json; writes for one project are queued one after
 * the other and land atomically (temp file + rename).
 */

export function remakesRoot() {
  return path.join(dataDir(), "remakes")
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

export function isRemakeId(id: string) {
  return UUID.test(id)
}

export function projectDir(id: string) {
  if (!isRemakeId(id)) throw new Error("Unknown remake.")
  return path.join(remakesRoot(), id)
}

/**
 * The files of a project the app serves and the steps read: the fixed media
 * names and plain file names inside the step folders. Anything else is refused.
 */
const FILE = /^(source\.mp4|trim\.mp4|remake\.mp4|side_by_side\.mp4|(shots|refs|keyframes|renders|guides|wan)\/[A-Za-z0-9][A-Za-z0-9._-]*)$/

export function projectFile(id: string, relative: string) {
  if (!FILE.test(relative) || relative.includes("..")) throw new Error("Invalid file.")
  return path.join(projectDir(id), relative)
}

function blank(id: string, title: string): Remake {
  const now = Date.now()
  return {
    id,
    title,
    createdAt: now,
    updatedAt: now,
    trim: { start: 0, end: 30 },
    scene: "",
    shots: [],
    lines: [],
    characters: [],
    consent: false,
    genre: DEFAULT_LOOK,
    style: "3d-animated",
    engine: "reanimate",
    size: "source",
    bars: false,
    tasks: [],
  }
}

export async function createProject(title: string) {
  const id = crypto.randomUUID()
  await mkdir(projectDir(id), { recursive: true })
  const project = blank(id, title.trim().slice(0, 120) || "Untitled remake")
  await write(project)
  return project
}

export async function readProject(id: string): Promise<Remake | undefined> {
  try {
    return JSON.parse(await readFile(path.join(projectDir(id), "project.json"), "utf8")) as Remake
  } catch {
    return undefined
  }
}

async function write(project: Remake) {
  const file = path.join(projectDir(project.id), "project.json")
  const temp = `${file}.${process.pid}.tmp`
  await writeFile(temp, JSON.stringify(project, null, 1))
  await rename(temp, file)
}

const globalForLocks = globalThis as { __remakeLocks?: Map<string, Promise<unknown>> }
const locks = (globalForLocks.__remakeLocks ??= new Map())

/**
 * Changes a project: `change` gets the current state and edits it in place
 * (or returns a replacement). Calls for one project run one at a time.
 */
export function updateProject(
  id: string,
  change: (project: Remake) => void | Remake | Promise<void | Remake>
): Promise<Remake> {
  const previous = locks.get(id) ?? Promise.resolve()
  const next = previous
    .catch(() => undefined)
    .then(async () => {
      const current = await readProject(id)
      if (!current) throw new Error("This remake no longer exists.")
      const result = (await change(current)) ?? current
      result.updatedAt = Date.now()
      await write(result)
      return result
    })
  locks.set(id, next)
  void next.finally(() => {
    if (locks.get(id) === next) locks.delete(id)
  }).catch(() => undefined)
  return next
}

export async function listProjects(): Promise<Remake[]> {
  const entries = await readdir(remakesRoot(), { withFileTypes: true }).catch(() => [])
  const projects: Remake[] = []
  for (const entry of entries) {
    if (!entry.isDirectory() || !isRemakeId(entry.name)) continue
    const project = await readProject(entry.name)
    if (project) projects.push(project)
  }
  return projects.sort((a, b) => b.createdAt - a.createdAt)
}

export function summarize(project: Remake): RemakeSummary {
  return {
    id: project.id,
    title: project.title,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
    thumbnail: project.shots[0]?.keyframe?.file ?? project.shots[0]?.image,
    shots: project.shots.length,
    done: Boolean(project.output),
    busy: project.tasks.some((task) => task.status === "queued" || task.status === "running"),
  }
}

export async function deleteProject(id: string) {
  await rm(projectDir(id), { recursive: true, force: true })
}

/** Removes files a project no longer points at (old takes are kept until then). */
export async function removeFiles(id: string, relatives: string[]) {
  for (const relative of relatives) {
    await rm(projectFile(id, relative), { force: true }).catch(() => undefined)
  }
}

export async function fileExists(id: string, relative: string) {
  return (await stat(projectFile(id, relative)).catch(() => null))?.isFile() ?? false
}

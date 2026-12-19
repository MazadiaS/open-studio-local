import { createReadStream } from "node:fs"
import { mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises"
import path from "node:path"
import { Readable } from "node:stream"

import { dataDir } from "@/lib/local/paths"

/**
 * Local edition: files live on this PC's disk under `data/media`, keyed the
 * same way the upstream S3 bucket was, and the app serves them itself.
 */
function mediaRoot() {
  return path.join(dataDir(), "media")
}

/** The file behind a key. Keys never leave the media folder. */
function fileFor(key: string) {
  const root = mediaRoot()
  const file = path.resolve(root, key)
  if (!file.startsWith(root + path.sep)) throw new Error("Invalid storage key.")
  return file
}

const EXTENSIONS: Record<string, string> = {
  "video/mp4": "mp4",
  "video/quicktime": "mov",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/wav": "wav",
}

export function extensionFor(contentType: string) {
  return EXTENSIONS[contentType.split(";")[0].trim()] ?? "bin"
}

/** Where every organization's uploads live. */
export const UPLOADS_ROOT = "uploads/"
/**
 * Uploads are references for a generation about to start, not a library:
 * each one is deleted this long after it was stored.
 */
export const UPLOAD_TTL_MS = 24 * 60 * 60 * 1000

/** Where an organization's uploads live. Requests may only reference these. */
export function uploadPrefix(orgId: string) {
  return `${UPLOADS_ROOT}${orgId}/`
}

export function outputKey(
  orgId: string,
  generationId: string,
  index: number,
  contentType: string
) {
  return `generations/${orgId}/${generationId}/${index}.${extensionFor(contentType)}`
}

export async function putObject(key: string, body: Uint8Array, _contentType: string) {
  const file = fileFor(key)
  await mkdir(path.dirname(file), { recursive: true })
  await writeFile(file, body)
}

export async function readObject(key: string) {
  return new Uint8Array(await readFile(fileFor(key)))
}

/** Every file stored under a prefix. */
export async function listObjects(prefix: string) {
  const objects: { key: string; size: number; modifiedAt: Date }[] = []
  const root = mediaRoot()
  const entries = await readdir(fileFor(prefix), {
    recursive: true,
    withFileTypes: true,
  }).catch(() => [])

  for (const entry of entries) {
    if (!entry.isFile()) continue
    const file = path.join(entry.parentPath, entry.name)
    const info = await stat(file)
    objects.push({
      key: path.relative(root, file).split(path.sep).join("/"),
      size: info.size,
      modifiedAt: info.mtime,
    })
  }
  return objects
}

export async function deleteObject(key: string) {
  await rm(fileFor(key), { force: true })
}

const TYPES: Record<string, string> = Object.fromEntries(
  Object.entries(EXTENSIONS).map(([type, extension]) => [extension, type])
)

/**
 * Streams a stored file, honouring `Range` so video players can seek.
 * `downloadAs` makes the browser save it.
 */
export async function serveObject(
  key: string,
  request: Request,
  { downloadAs }: { downloadAs?: string } = {}
) {
  const file = fileFor(key)
  const info = await stat(file).catch(() => null)
  if (!info?.isFile()) return new Response("File not found.", { status: 404 })

  const headers = new Headers({
    "Content-Type": TYPES[path.extname(file).slice(1)] ?? "application/octet-stream",
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, max-age=3600",
  })
  if (downloadAs) headers.set("Content-Disposition", `attachment; filename="${downloadAs}"`)

  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") ?? "")
  let start = 0
  let end = info.size - 1
  if (range && (range[1] || range[2])) {
    if (range[1]) {
      start = Number(range[1])
      if (range[2]) end = Math.min(end, Number(range[2]))
    } else {
      start = Math.max(0, info.size - Number(range[2]))
    }
    if (start > end || start >= info.size) {
      headers.set("Content-Range", `bytes */${info.size}`)
      return new Response(null, { status: 416, headers })
    }
    headers.set("Content-Range", `bytes ${start}-${end}/${info.size}`)
  }
  headers.set("Content-Length", String(end - start + 1))

  const body = Readable.toWeb(createReadStream(file, { start, end })) as ReadableStream
  return new Response(body, { status: range && (range[1] || range[2]) ? 206 : 200, headers })
}

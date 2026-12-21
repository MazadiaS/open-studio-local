import { createWriteStream } from "node:fs"
import { rename, rm } from "node:fs/promises"
import path from "node:path"
import { Readable, Transform } from "node:stream"
import { pipeline } from "node:stream/promises"
import type { ReadableStream as WebReadableStream } from "node:stream/web"

import { probeVideo } from "@/lib/recast/media"
import { MAX_SECONDS, MIN_SECONDS } from "@/lib/recast/sizes"
import { isRecastId, projectDir, projectFile, readProject, removeFiles, updateProject } from "@/lib/recast/store"
import { viewOf } from "@/lib/recast/view"
import { requireMember } from "@/lib/server/session"

const MB = 1024 * 1024
/**
 * Clips up to 300 MB. This route is outside proxy.ts's matcher, so the body is
 * streamed to disk instead of being buffered in memory first; the size is
 * checked here, from the declared length and while it streams.
 */
const LIMIT = 300 * MB
const TYPES: Record<string, string> = {
  "video/mp4": "mp4",
  "video/quicktime": "mov",
  "video/webm": "webm",
  "video/x-matroska": "mkv",
}

/**
 * The source clip, sent as the raw request body (Content-Type = the file's
 * type, X-File-Name = its name) and streamed to source.<ext>. Replacing the
 * source clears the prepared clip and everything made from it (runs stay).
 */
export async function POST(request: Request, { params }: RouteContext<"/api/recasts/[id]/source">) {
  const member = await requireMember()
  if (member.error) return member.error
  const { id } = await params
  const project = isRecastId(id) ? await readProject(id) : undefined
  if (!project) return Response.json({ error: "Not found." }, { status: 404 })
  if (project.tasks.some((task) => task.status === "running" || task.status === "queued")) {
    return Response.json({ error: "Wait for the queued and running tasks to finish." }, { status: 409 })
  }
  const type = (request.headers.get("content-type") ?? "").split(";")[0].trim()
  const extension = TYPES[type]
  if (!extension) return Response.json({ error: "Use an MP4, MOV, WebM or MKV clip." }, { status: 415 })
  if (request.headers.has("transfer-encoding")) return Response.json({ error: "Length required." }, { status: 411 })
  const length = Number(request.headers.get("content-length") ?? 0)
  if (!(length > 0 && length <= LIMIT)) return Response.json({ error: "Clips up to 300 MB." }, { status: 413 })
  if (!request.body) return Response.json({ error: "Attach a clip." }, { status: 400 })

  const upload = path.join(projectDir(id), "upload.tmp")
  try {
    let received = 0
    const limit = new Transform({
      transform(chunk: Buffer, _encoding, callback) {
        received += chunk.length
        callback(received > LIMIT ? new Error("Clips up to 300 MB.") : null, chunk)
      },
    })
    await pipeline(Readable.fromWeb(request.body as unknown as WebReadableStream), limit, createWriteStream(upload))
    const info = await probeVideo(upload)
    if (info.duration < MIN_SECONDS) {
      return Response.json({ error: `The clip is ${info.duration.toFixed(1)} s; it must be at least ${MIN_SECONDS} s.` }, { status: 400 })
    }
    const file = `source.${extension}`
    // Only one source: an older one with another extension goes.
    await removeFiles(id, ["source.mp4", "source.mov", "source.webm", "source.mkv"])
    await rename(upload, projectFile(id, file))
    await rm(path.join(projectDir(id), "masks"), { recursive: true, force: true })
    await removeFiles(id, ["work.mp4", "audio.m4a", "first.png", ...(project.keyframe ? [project.keyframe.file] : [])])
    const name = (request.headers.get("x-file-name") ?? "").slice(0, 200)
    const updated = await updateProject(id, (p) => {
      p.source = {
        file,
        name: safeDecode(name) || "clip",
        duration: info.duration,
        width: info.width,
        height: info.height,
        fps: info.fps,
        hasAudio: info.hasAudio,
        codec: info.codec,
      }
      p.trim = { start: 0, end: Math.round(Math.min(info.duration, MAX_SECONDS) * 1000) / 1000 }
      p.work = undefined
      p.audio = undefined
      p.first = undefined
      p.keyframe = undefined
      // Points and masks belong to the old clip's first frame.
      for (const target of p.targets) {
        target.points = []
        target.negative = []
        target.mask = undefined
      }
    })
    return Response.json({ recast: await viewOf(updated) })
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "The upload failed." }, { status: 400 })
  } finally {
    await rm(upload, { force: true })
  }
}

function safeDecode(value: string) {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

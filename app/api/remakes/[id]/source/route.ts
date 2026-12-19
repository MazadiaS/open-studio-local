import { createWriteStream } from "node:fs"
import { rm } from "node:fs/promises"
import { Readable } from "node:stream"
import { pipeline } from "node:stream/promises"
import type { ReadableStream as WebReadableStream } from "node:stream/web"

import { runHelper } from "@/lib/remake/python"
import { isRemakeId, projectDir, projectFile, readProject, updateProject } from "@/lib/remake/store"
import { viewOf } from "@/lib/remake/view"
import { requireMember } from "@/lib/server/session"

const MB = 1024 * 1024
/** Same as reference uploads (proxy.ts / next.config.ts); longer films: paste a URL or trim first. */
const LIMIT = 100 * MB
const TYPES = new Set(["video/mp4", "video/quicktime", "video/x-matroska", "video/webm"])

/**
 * The source clip, sent as the raw request body (Content-Type = the file's
 * type, X-File-Name = its name) and streamed to source.mp4. Replacing the
 * source clears the trim and everything made from it.
 */
export async function POST(request: Request, { params }: RouteContext<"/api/remakes/[id]/source">) {
  const member = await requireMember()
  if (member.error) return member.error
  const { id } = await params
  const project = isRemakeId(id) ? await readProject(id) : undefined
  if (!project) return Response.json({ error: "Not found." }, { status: 404 })
  if (project.tasks.some((task) => task.status === "running" || task.status === "queued")) {
    return Response.json({ error: "Wait for the running steps to finish." }, { status: 409 })
  }
  const type = (request.headers.get("content-type") ?? "").split(";")[0].trim()
  if (!TYPES.has(type)) return Response.json({ error: "Use an MP4, MOV, MKV or WebM clip." }, { status: 415 })
  const length = Number(request.headers.get("content-length") ?? 0)
  if (!(length > 0 && length <= LIMIT)) {
    return Response.json({ error: "Clips up to 100 MB; paste a URL for longer ones." }, { status: 413 })
  }
  if (!request.body) return Response.json({ error: "Attach a clip." }, { status: 400 })

  const upload = `${projectDir(id)}/upload.tmp`
  try {
    await pipeline(Readable.fromWeb(request.body as unknown as WebReadableStream), createWriteStream(upload))
    // Probed and, unless it is already H.264 MP4, copied to one (browsers and every step read that).
    const info = await runHelper<{
      duration: number
      width: number
      height: number
      fps: number
      hasAudio: boolean
      videoCodec: string
    }>(["probe", upload])
    const { rename } = await import("node:fs/promises")
    if (type === "video/mp4" && info.videoCodec === "h264") {
      await rename(upload, projectFile(id, "source.mp4"))
    } else {
      await runHelper(["trim", upload, projectFile(id, "source.mp4"), "0", String(info.duration + 1)], {
        timeoutMs: 30 * 60 * 1000,
      })
    }
    const name = (request.headers.get("x-file-name") ?? "").slice(0, 200)
    const updated = await updateProject(id, (p) => {
      p.source = {
        kind: "upload",
        name: decodeURIComponent(name) || "clip",
        file: "source.mp4",
        duration: info.duration,
        width: info.width,
        height: info.height,
        fps: info.fps,
        hasAudio: info.hasAudio,
      }
      p.trim = { start: 0, end: Math.min(info.duration, 30) }
      p.trimmed = undefined
      p.analysis = undefined
      p.shots = []
      p.lines = []
      p.output = undefined
    })
    return Response.json({ remake: await viewOf(updated) })
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "The upload failed." },
      { status: 400 }
    )
  } finally {
    await rm(upload, { force: true })
  }
}

import { stat } from "node:fs/promises"
import path from "node:path"

import { fileStream } from "@/lib/local/file-stream"
import { isRemakeId, projectFile } from "@/lib/remake/store"
import { requireMember } from "@/lib/server/session"

const TYPES: Record<string, string> = {
  ".mp4": "video/mp4",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".wav": "audio/wav",
}

/**
 * A remake's media (clips, frames, keyframes, renders, the final cut), with
 * HTTP Range so videos seek. `?download` saves it instead.
 */
export async function GET(request: Request, { params }: RouteContext<"/api/remakes/[id]/file/[...path]">) {
  const member = await requireMember()
  if (member.error) return member.error
  const { id, path: parts } = await params
  let file: string
  try {
    if (!isRemakeId(id)) throw new Error()
    file = projectFile(id, parts.join("/"))
  } catch {
    return new Response("File not found.", { status: 404 })
  }
  const info = await stat(file).catch(() => null)
  if (!info?.isFile()) return new Response("File not found.", { status: 404 })

  const headers = new Headers({
    "Content-Type": TYPES[path.extname(file)] ?? "application/octet-stream",
    "Accept-Ranges": "bytes",
    // Takes are new files with new names; the fixed names (remake.mp4) change in place.
    "Cache-Control": "no-cache",
  })
  if (new URL(request.url).searchParams.has("download")) {
    headers.set("Content-Disposition", `attachment; filename="${path.basename(file)}"`)
  }
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") ?? "")
  let start = 0
  let end = info.size - 1
  const partial = Boolean(range && (range[1] || range[2]))
  if (range && partial) {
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
  const body = fileStream(file, start, end)
  return new Response(body, { status: partial ? 206 : 200, headers })
}

import { stat } from "node:fs/promises"
import path from "node:path"

import { fileStream } from "@/lib/local/file-stream"
import { isRecastId, projectFile } from "@/lib/recast/store"
import { requireMember } from "@/lib/server/session"

const TYPES: Record<string, string> = {
  ".mp4": "video/mp4",
  ".mov": "video/quicktime",
  ".webm": "video/webm",
  ".mkv": "video/x-matroska",
  ".m4a": "audio/mp4",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
}

/**
 * A recast's media (?path=work.mp4, runs/<run>/result.mp4, ...), with HTTP
 * Range so videos seek. Only the project's known file names are served.
 * `&download` saves it instead.
 */
export async function GET(request: Request, { params }: RouteContext<"/api/recasts/[id]/file">) {
  const member = await requireMember()
  if (member.error) return member.error
  const { id } = await params
  const search = new URL(request.url).searchParams
  let file: string
  try {
    if (!isRecastId(id)) throw new Error()
    file = projectFile(id, search.get("path") ?? "")
  } catch {
    return new Response("File not found.", { status: 404 })
  }
  const info = await stat(file).catch(() => null)
  if (!info?.isFile()) return new Response("File not found.", { status: 404 })

  const headers = new Headers({
    "Content-Type": TYPES[path.extname(file)] ?? "application/octet-stream",
    "Accept-Ranges": "bytes",
    // New takes get new names; fixed names (work.mp4, result.mp4) change in place.
    "Cache-Control": "no-cache",
  })
  if (search.has("download")) headers.set("Content-Disposition", `attachment; filename="${path.basename(file)}"`)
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
  return new Response(fileStream(file, start, end), { status: partial ? 206 : 200, headers })
}

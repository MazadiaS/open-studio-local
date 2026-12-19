import { NextResponse, type NextRequest } from "next/server"

const MB = 1024 * 1024

/**
 * The largest request body each route takes. Bodies are buffered in memory
 * before a route handler sees them, so the size is settled here, from the
 * declared length, before any of it is read. Keep the upload limit in step
 * with `proxyClientMaxBodySize` in next.config.ts.
 */
const BODY_LIMIT = 1 * MB
const UPLOAD_BODY_LIMIT = 101 * MB

export default function proxy(request: NextRequest) {
  // A body with no declared length could be any size.
  if (request.headers.has("transfer-encoding")) {
    return new Response("Length required.", { status: 411 })
  }

  const path = request.nextUrl.pathname
  // Reference uploads, and Scene Remake's source clip and character pictures.
  const upload =
    path === "/api/uploads" || /^\/api\/remakes\/[0-9a-f-]{36}\/(source|refs)$/.test(path)
  const length = Number(request.headers.get("content-length") ?? 0)
  if (!(length <= (upload ? UPLOAD_BODY_LIMIT : BODY_LIMIT))) {
    return new Response("Request body too large.", { status: 413 })
  }
  return NextResponse.next()
}

export const config = {
  matcher: ["/(api|trpc)(.*)"],
}

import { experimental_getVideoStatus as getVideoStatus, type JSONValue } from "ai"

import { VIDEO_MODEL, type VideoStatusResponse } from "@/lib/video-model"

/** Makes one status check for a generation started by `POST /api/video`. */
export async function POST(request: Request) {
  const body: { operation?: JSONValue } | null = await request
    .json()
    .catch(() => null)

  if (body?.operation == null) {
    return Response.json({ error: "Missing operation." }, { status: 400 })
  }

  try {
    const result = await getVideoStatus(VIDEO_MODEL, {
      operation: body.operation,
    })

    if (result.status === "pending") {
      return Response.json({ status: "pending" } satisfies VideoStatusResponse)
    }

    if (result.status === "error") {
      return Response.json({
        status: "error",
        error: result.error,
      } satisfies VideoStatusResponse)
    }

    const video = result.videos[0]
    const url =
      video?.type === "url"
        ? video.url
        : video?.type === "base64"
          ? `data:${video.mediaType};base64,${video.data}`
          : null

    return Response.json(
      (url
        ? { status: "completed", url }
        : {
            status: "error",
            error: "The generation finished without a playable video.",
          }) satisfies VideoStatusResponse
    )
  } catch (error) {
    console.error("Failed to check video status", error)
    return Response.json(
      {
        error:
          error instanceof Error ? error.message : "Could not check the status.",
      },
      { status: 502 }
    )
  }
}

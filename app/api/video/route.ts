import { experimental_startVideo as startVideo } from "ai"

import { RESOLUTIONS, VIDEO_MODEL, parseVideoSettings } from "@/lib/video-model"

/**
 * Starts a video generation on AI Gateway and returns straight away with an
 * opaque `operation` reference. The client polls `/api/video/status` with it.
 */
export async function POST(request: Request) {
  const settings = parseVideoSettings(await request.json().catch(() => null))

  if (!settings) {
    return Response.json({ error: "Invalid video settings." }, { status: 400 })
  }

  try {
    const { operation } = await startVideo({
      model: VIDEO_MODEL,
      prompt: settings.prompt,
      duration: settings.duration,
      aspectRatio: settings.aspectRatio,
      resolution: RESOLUTIONS[settings.resolution],
      generateAudio: settings.audio,
    })

    return Response.json({ operation })
  } catch (error) {
    console.error("Failed to start video generation", error)
    return Response.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Could not start the generation.",
      },
      { status: 502 }
    )
  }
}

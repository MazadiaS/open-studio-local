import { connection } from "next/server"

import { runHelper } from "@/lib/remake/python"
import { requireMember } from "@/lib/server/session"

export type SearchItem = {
  id: string
  url: string
  title: string
  channel?: string
  duration?: number
  thumbnail?: string
}

/** "Describe the scene": the first 8 YouTube results for the words (yt-dlp, metadata only). */
export async function GET(request: Request) {
  await connection()
  const member = await requireMember()
  if (member.error) return member.error
  const query = (new URL(request.url).searchParams.get("q") ?? "").trim().slice(0, 200)
  if (query.length < 3) return Response.json({ error: "Describe the scene in a few words." }, { status: 400 })
  try {
    const result = await runHelper<{ items: SearchItem[] }>(["search", query, "--count", "8"], {
      timeoutMs: 2 * 60 * 1000,
    })
    return Response.json({ items: result.items.filter((item) => item.url) })
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Search failed." }, { status: 502 })
  }
}

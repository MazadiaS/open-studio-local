import { connection } from "next/server"

import { createProject, listProjects, summarize } from "@/lib/remake/store"
import { requireMember } from "@/lib/server/session"

/** Every Scene Remake project, newest first. */
export async function GET() {
  await connection()
  const member = await requireMember()
  if (member.error) return member.error
  return Response.json({ remakes: (await listProjects()).map(summarize) })
}

/** Starts an empty project; the editor page takes it from there. */
export async function POST(request: Request) {
  const member = await requireMember()
  if (member.error) return member.error
  const body = (await request.json().catch(() => ({}))) as { title?: unknown }
  const title = typeof body.title === "string" ? body.title : ""
  const project = await createProject(title)
  return Response.json({ remake: project })
}

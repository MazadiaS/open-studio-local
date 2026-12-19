import { and, eq } from "drizzle-orm"

import { getDb, schema } from "@/lib/db"
import { requireMember } from "@/lib/server/session"
import { extensionFor, serveObject } from "@/lib/storage"

/**
 * A file name from the first words of a prompt, such as `neon-city-at-night`.
 * Prompts with no ASCII letters or digits (empty video-edit prompts, emoji,
 * non-Latin scripts) fall back to `generation`, keeping the header ASCII.
 */
function fileName(prompt: string) {
  const words = prompt.toLowerCase().match(/[a-z0-9]+/g) ?? []
  return words.slice(0, 6).join("-") || "generation"
}

/**
 * The permanent address of a generation's result; `?i=` picks one of several.
 * Local edition: the file is streamed from disk (with Range, for seeking).
 * `?download` saves the file instead, named after its prompt.
 */
export async function GET(
  request: Request,
  { params }: RouteContext<"/api/generations/[id]/file">
) {
  const member = await requireMember()
  if (member.error) return member.error

  const { id } = await params
  const [generation] = await getDb()
    .select({
      outputs: schema.generations.outputs,
      settings: schema.generations.settings,
    })
    .from(schema.generations)
    .where(
      and(
        eq(schema.generations.id, id),
        eq(schema.generations.orgId, member.orgId)
      )
    )
    // An id that is not a uuid matches nothing.
    .catch(() => [])

  const query = new URL(request.url).searchParams
  const index = Number(query.get("i") ?? 0)
  const output = generation?.outputs[index]

  if (!output) {
    return new Response("File not found.", { status: 404 })
  }

  return serveObject(output.key, request, {
    downloadAs: query.has("download")
      ? `${fileName(generation.settings.prompt)}-${index + 1}.${extensionFor(output.contentType)}`
      : undefined,
  })
}

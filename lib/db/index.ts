import { mkdirSync } from "node:fs"
import path from "node:path"

import { PGlite } from "@electric-sql/pglite"
import { drizzle } from "drizzle-orm/pglite"
import { migrate } from "drizzle-orm/pglite/migrator"

import * as schema from "@/lib/db/schema"
import { dataDir } from "@/lib/local/paths"

/**
 * Local edition: an embedded Postgres (PGlite) in `data/db` instead of a
 * Postgres server. Same schema and migrations as upstream. Only one process
 * may open the folder, so the generation worker runs inside the app process.
 */
function connect() {
  // PGlite creates its own folder but not missing parents.
  mkdirSync(dataDir(), { recursive: true })
  const client = new PGlite(path.join(dataDir(), "db"))
  return drizzle(client, { schema, casing: "snake_case" })
}

// Kept on globalThis so dev hot reloads and every bundle share one database.
const globalForDb = globalThis as {
  __db?: ReturnType<typeof connect>
  __dbReady?: Promise<void>
}

/** The database, opened on first use so builds do not touch it. */
export function getDb() {
  return (globalForDb.__db ??= connect())
}

/** Applies the SQL migrations in `drizzle/` once per process. */
export function migrateDb() {
  return (globalForDb.__dbReady ??= migrate(getDb(), {
    migrationsFolder: path.join(process.cwd(), "drizzle"),
  }))
}

export { schema }

import { drizzle } from "drizzle-orm/postgres-js"
import postgres from "postgres"

import * as schema from "@/lib/db/schema"

function connect() {
  const url = process.env.DATABASE_URL
  if (!url) throw new Error("DATABASE_URL is not set.")

  // Idle connections close on their own, so a Trigger.dev run suspended in a
  // wait does not hold one, and a dropped one is reopened on the next query.
  return drizzle(postgres(url, { max: 5, idle_timeout: 20 }), {
    schema,
    casing: "snake_case",
  })
}

// Kept on globalThis so dev hot reloads reuse one pool instead of leaking them.
const globalForDb = globalThis as { __db?: ReturnType<typeof connect> }

/** The database, connected on first use so builds do not need DATABASE_URL. */
export function getDb() {
  return (globalForDb.__db ??= connect())
}

export { schema }

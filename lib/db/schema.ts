import {
  boolean,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core"

import type { AspectRatio, Duration, Resolution } from "@/lib/video-model"

/** One video generation a user asked for, from request to stored file. */
export const generations = pgTable(
  "generations",
  {
    id: uuid().primaryKey().defaultRandom(),
    /** Clerk user id. */
    userId: text().notNull(),
    /** The `generate-video` Trigger.dev run doing the work. */
    runId: text(),
    prompt: text().notNull(),
    duration: integer().$type<Duration>().notNull(),
    aspectRatio: text().$type<AspectRatio>().notNull(),
    resolution: text().$type<Resolution>().notNull(),
    audio: boolean().notNull(),
    status: text()
      .$type<"pending" | "completed" | "error">()
      .notNull()
      .default("pending"),
    /** Where the finished video lives in the bucket. */
    storageKey: text(),
    error: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp({ withTimezone: true }),
  },
  (table) => [index("generations_user_created_idx").on(table.userId, table.createdAt)]
)

export type GenerationRow = typeof generations.$inferSelect

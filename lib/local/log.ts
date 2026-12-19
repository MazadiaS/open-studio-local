import { appendFileSync, mkdirSync } from "node:fs"
import path from "node:path"

import { dataDir } from "@/lib/local/paths"

/**
 * Local edition of upstream's Sentry logging: one line of JSON per event in
 * `data/logs/app.log`, and the console.
 */
type Attributes = Record<string, unknown>

function write(level: "info" | "warn" | "error", message: string, attributes: Attributes = {}) {
  const flat = Object.fromEntries(
    Object.entries(attributes).map(([key, value]) => [
      key,
      value instanceof Error ? value.message : value,
    ])
  )
  const line = JSON.stringify({ time: new Date().toISOString(), level, message, ...flat })
  ;(level === "error" ? console.error : level === "warn" ? console.warn : console.log)(line)
  try {
    const dir = path.join(dataDir(), "logs")
    mkdirSync(dir, { recursive: true })
    appendFileSync(path.join(dir, "app.log"), line + "\n")
  } catch {
    // Logging must never break a generation.
  }
}

export const log = {
  info: (message: string, attributes?: Attributes) => write("info", message, attributes),
  warn: (message: string, attributes?: Attributes) => write("warn", message, attributes),
  error: (message: string, attributes?: Attributes) => write("error", message, attributes),
}

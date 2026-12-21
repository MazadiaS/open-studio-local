import { spawn } from "node:child_process"
import { readFile } from "node:fs/promises"
import path from "node:path"

/**
 * Runs the Scene Remake CPU helper (OPENSTUDIO_REMAKE_DIR, default ../remake, its own venv):
 * `python -I -m osl_remake <command> ...`. The helper prints
 * `@@progress {"step": ...}` while it works and `@@result {...}` (or
 * `@@error {...}`) at the end. It lowers its own CPU priority and makes itself
 * the kernel's first pick if RAM runs out (oom_score_adj 1000), which alone
 * does not save ComfyUI from a global OOM.
 *
 * It also runs inside its own memory cap (a transient systemd user scope,
 * MemoryMax + MemorySwapMax=0), so a helper that grows is killed alone instead
 * of pushing the PC into a global OOM that takes ComfyUI with it (H3 peaks at
 * ~30 GB of the 32 GB; the kernel killed ComfyUI that way on 2026-12-20).
 * OPENSTUDIO_HELPER_MEMORY_MAX sets the cap (default 3G: whisper medium peaks
 * at 2.24 GB); "off" runs it uncapped. If the scope cannot be made, the step
 * fails rather than run uncapped.
 */

const MEMORY_MAX = process.env.OPENSTUDIO_HELPER_MEMORY_MAX ?? "3G"

export function remakeHelperDir() {
  return path.resolve(process.env.OPENSTUDIO_REMAKE_DIR ?? path.join(process.cwd(), "..", "remake"))
}

function pythonPath() {
  return path.join(remakeHelperDir(), ".venv", "bin", "python")
}

export class HelperError extends Error {}

export function runHelper<T = Record<string, unknown>>(
  args: string[],
  options: { onStep?: (step: string) => void; timeoutMs?: number; cwd?: string } = {}
): Promise<T> {
  return new Promise((resolve, reject) => {
    const helper = [pythonPath(), "-I", "-m", "osl_remake", ...args]
    const capped = MEMORY_MAX !== "off"
    const command = capped
      ? ["systemd-run", "--user", "--scope", "--quiet", "-p", `MemoryMax=${MEMORY_MAX}`, "-p", "MemorySwapMax=0", ...helper]
      : helper
    const child = spawn(command[0], command.slice(1), {
      cwd: options.cwd ?? remakeHelperDir(),
      env: {
        PATH: process.env.PATH ?? "/usr/bin:/bin",
        HOME: process.env.HOME ?? "",
        LANG: "C.UTF-8",
        // systemd-run --user finds the user manager through these.
        ...(process.env.XDG_RUNTIME_DIR && { XDG_RUNTIME_DIR: process.env.XDG_RUNTIME_DIR }),
        ...(process.env.DBUS_SESSION_BUS_ADDRESS && { DBUS_SESSION_BUS_ADDRESS: process.env.DBUS_SESSION_BUS_ADDRESS }),
        // Only cached models: the helper never downloads one.
        HF_HUB_OFFLINE: "1",
        // Fewer malloc arenas: whisper's peak RAM drops (it shares the PC with ComfyUI).
        MALLOC_ARENA_MAX: "2",
        ...(process.env.OPENSTUDIO_WHISPER_MODEL && {
          OPENSTUDIO_WHISPER_MODEL: process.env.OPENSTUDIO_WHISPER_MODEL,
        }),
      } as unknown as NodeJS.ProcessEnv,
      stdio: ["ignore", "pipe", "pipe"],
    })
    let result: T | undefined
    let error: string | undefined
    let buffer = ""
    const stderr: string[] = []
    const timer = options.timeoutMs
      ? setTimeout(() => {
          error = `The ${args[0]} step took longer than ${Math.round(options.timeoutMs! / 60000)} min and was stopped.`
          child.kill("SIGTERM")
        }, options.timeoutMs)
      : undefined

    child.stdout.setEncoding("utf8")
    child.stdout.on("data", (chunk: string) => {
      buffer += chunk
      let newline: number
      while ((newline = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, newline).trim()
        buffer = buffer.slice(newline + 1)
        try {
          if (line.startsWith("@@progress ")) options.onStep?.(JSON.parse(line.slice(11)).step)
          else if (line.startsWith("@@result ")) result = JSON.parse(line.slice(9))
          else if (line.startsWith("@@error ")) error = JSON.parse(line.slice(8)).error
        } catch {
          // A malformed line is not worth failing the step for.
        }
      }
    })
    child.stderr.setEncoding("utf8")
    child.stderr.on("data", (chunk: string) => {
      stderr.push(chunk)
      if (stderr.length > 50) stderr.shift()
    })
    child.on("error", (cause) => {
      if (timer) clearTimeout(timer)
      reject(
        new HelperError(
          `The remake helper could not start (${cause.message}). Is ${pythonPath()} there? See remake/README.md.`
        )
      )
    })
    child.on("close", (code, signal) => {
      if (timer) clearTimeout(timer)
      if (code === 0 && result) return resolve(result)
      const tail = stderr.join("").trim().split("\n").slice(-3).join(" | ")
      if (capped && !result && /Failed to (start|connect)|systemd-run/i.test(tail) && code !== 0 && !signal) {
        return reject(
          new HelperError(
            `Could not give the ${args[0]} step its memory cap (systemd-run --user): ${tail}. Not running it uncapped; ` +
              "set OPENSTUDIO_HELPER_MEMORY_MAX=off only if ComfyUI is not running."
          )
        )
      }
      // A scope that hits its cap: the kernel kills the biggest process in it, systemd then stops the rest (SIGTERM).
      const killed =
        signal === "SIGKILL" || code === 137 || (capped && signal === "SIGTERM")
          ? capped
            ? ` It was killed: it went over its ${MEMORY_MAX} memory cap (or the PC ran out of RAM). Try again when ComfyUI is idle.`
            : " It was killed (out of memory?)."
          : ""
      reject(new HelperError(error ?? `The ${args[0]} step failed (exit ${code ?? signal}).${killed} ${tail}`.trim()))
    })
  })
}

/** MemAvailable from /proc/meminfo, in GB (Infinity where there is none, e.g. a Mac). */
export async function availableRamGb() {
  try {
    const info = await readFile("/proc/meminfo", "utf8")
    const kb = Number(/MemAvailable:\s+(\d+)/.exec(info)?.[1])
    return Number.isFinite(kb) ? kb / 1024 / 1024 : Infinity
  } catch {
    return Infinity
  }
}

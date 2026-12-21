import { execFile, spawn } from "node:child_process"
import { openSync, closeSync } from "node:fs"
import { mkdir, readFile, rm, writeFile } from "node:fs/promises"
import { homedir } from "node:os"
import path from "node:path"
import { promisify } from "node:util"

import { freeIfIdle, getQueue, objectInfo, type Graph } from "@/lib/local/comfy"
import { log } from "@/lib/local/log"
import { dataDir } from "@/lib/local/paths"

/**
 * Qwen-Image-Edit-2511 for Scene Remake keyframes: a second ComfyUI
 * (~/turtle-drive-v2/comfy, GGUF Q4 + Lightning 4-step LoRA) on :8190 that is
 * only running while keyframes are made. The same server runs Wan2.2-Animate
 * for motion transfer (lib/local/wan-animate.ts); startQwen/stopQwen manage
 * the server whatever graph it runs. Port of ~/turtle-snow/qwen_edit.py
 * (graph) and qwen_cu.sh / qwen_batch.sh (start, PID, stop):
 * - start only when the H3 ComfyUI's queue is empty, after POST /free there
 *   (Qwen ~15 GB RAM and H3 ~30 GB never together on this 32 GB PC);
 * - the PID is found with pgrep after the start and kept in
 *   data/remakes/qwen.pid, so a restarted app still stops it;
 * - it is stopped by that PID only (never pkill -f), and only if this app
 *   started it: a Qwen server someone else started is used, never stopped.
 */

export const QWEN_URL = process.env.OPENSTUDIO_QWEN_URL ?? "http://127.0.0.1:8190"
export const QWEN_DIR = process.env.OPENSTUDIO_QWEN_DIR ?? path.join(homedir(), "turtle-drive-v2", "comfy")
const QWEN_PORT = new URL(QWEN_URL).port || "80"
/** Seconds to wait for the server to answer after it is started. */
const START_TIMEOUT_MS = 180_000

export const QWEN_FILES = {
  unet: "qwen-image-edit-2511-Q4_K_M.gguf",
  lora: "Qwen-Image-Edit-2511-Lightning-4steps-V1.0-bf16.safetensors",
  clip: "qwen_2.5_vl_7b_fp8_scaled.safetensors",
  vae: "qwen_image_vae.safetensors",
}

const run = promisify(execFile)

function pidFile() {
  return path.join(dataDir(), "remakes", "qwen.pid")
}

type PidRecord = { pid: number; port: string; startedAt: number }

async function readPid(): Promise<PidRecord | undefined> {
  try {
    return JSON.parse(await readFile(pidFile(), "utf8")) as PidRecord
  } catch {
    return undefined
  }
}

/** The command line pattern of the server this app starts (for pgrep and the PID check). */
function serverPattern() {
  return `main.py --listen 127.0.0.1 --port ${QWEN_PORT}`
}

/** Is `pid` still the Qwen ComfyUI we started (and not a reused PID)? */
async function isOurServer(pid: number) {
  try {
    const cmdline = (await readFile(`/proc/${pid}/cmdline`, "utf8")).split("\0").join(" ")
    return cmdline.includes(serverPattern())
  } catch {
    return false
  }
}

export async function qwenUp() {
  try {
    await getQueue(QWEN_URL)
    return true
  } catch {
    return false
  }
}

/** Is a Qwen server running that this app started (pid file + live process)? */
export async function qwenOurs() {
  const record = await readPid()
  return Boolean(record && (await isOurServer(record.pid)))
}

/** Resident memory (GB) of the :8190 server this app started, or undefined when none is ours. */
export async function qwenResidentGb() {
  const record = await readPid()
  if (!record || !(await isOurServer(record.pid))) return undefined
  try {
    const status = await readFile(`/proc/${record.pid}/status`, "utf8")
    const kb = Number(/^VmRSS:\s+(\d+)\s+kB/m.exec(status)?.[1])
    return Number.isFinite(kb) ? kb / 1024 / 1024 : undefined
  } catch {
    return undefined
  }
}

/** The H3 ComfyUI's queue: running + pending (any client), or -1 when it does not answer. */
export async function h3QueueLength() {
  const queue = await getQueue().catch(() => undefined)
  return queue ? queue.queue_running.length + queue.queue_pending.length : -1
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * Makes sure Qwen can run: waits for an empty H3 queue, POST /free there,
 * starts :8190 (unless it is already up), records its PID. `onStep` reports
 * the wait; `deadline` bounds it.
 */
export async function startQwen(
  onStep: (step: string) => void,
  deadline: number,
  what = "the Qwen image editor"
) {
  if (await qwenUp()) {
    if (!(await qwenOurs())) log.info("Using a Qwen ComfyUI that was already running (not ours; it will not be stopped)")
    return
  }
  // H3 must be idle and unloaded first.
  for (;;) {
    if (Date.now() > deadline) throw new Error("Timed out waiting for the GPU to be free for keyframes.")
    const ahead = await h3QueueLength()
    if (ahead === 0 && (await freeIfIdle().catch(() => false))) break
    onStep(
      ahead > 0
        ? `Waiting for the GPU (${ahead} H3 ${ahead === 1 ? "job" : "jobs"} in ComfyUI)`
        : "Waiting for ComfyUI to answer"
    )
    await sleep(5000)
  }
  onStep("Freeing memory")
  await sleep(8000)

  onStep(`Starting ${what}`)
  await mkdir(path.join(dataDir(), "logs"), { recursive: true })
  const logFd = openSync(path.join(dataDir(), "logs", "qwen-comfy.log"), "a")
  const child = spawn(
    path.join(QWEN_DIR, ".venv", "bin", "python"),
    ["main.py", "--listen", "127.0.0.1", "--port", QWEN_PORT],
    { cwd: QWEN_DIR, detached: true, stdio: ["ignore", logFd, logFd] }
  )
  closeSync(logFd)
  let exited: number | null | undefined
  child.on("exit", (code) => (exited = code))
  child.on("error", (error) => log.error("Qwen ComfyUI did not start", { error }))
  child.unref()

  // The PID by pgrep after the start (as qwen_cu.sh), cross-checked with the child.
  await sleep(3000)
  const { stdout } = await run("pgrep", ["-f", serverPattern()]).catch(() => ({ stdout: "" }))
  const pids = stdout.split(/\s+/).filter(Boolean).map(Number)
  const pid = child.pid && pids.includes(child.pid) ? child.pid : pids[0]
  if (!pid) throw new Error("The Qwen image editor did not start (see data/logs/qwen-comfy.log).")
  // data/remakes/ does not exist until a Scene Remake project is made; Recast starts this server too.
  await mkdir(path.dirname(pidFile()), { recursive: true })
  await writeFile(pidFile(), JSON.stringify({ pid, port: QWEN_PORT, startedAt: Date.now() } satisfies PidRecord))
  log.info("Started the Qwen ComfyUI", { pid, port: QWEN_PORT })

  const until = Date.now() + START_TIMEOUT_MS
  while (Date.now() < until) {
    if (await qwenUp()) return
    if (exited !== undefined) {
      await rm(pidFile(), { force: true })
      throw new Error(`The Qwen image editor exited (${exited}); see data/logs/qwen-comfy.log.`)
    }
    await sleep(2000)
  }
  await stopQwen()
  throw new Error("The Qwen image editor did not answer in time; stopped it.")
}

/**
 * Deletes files this app put on the :8190 ComfyUI: its uploads ("openstudio/<name>"
 * input names) and outputs (subfolder "openstudio"). Nothing else is touched.
 */
export async function removeSideFiles(files: { inputs?: string[]; outputs?: { subfolder: string; filename: string }[] }) {
  const safe = /^[A-Za-z0-9][A-Za-z0-9._-]*$/
  const paths: string[] = []
  for (const name of files.inputs ?? []) {
    const [folder, file, ...rest] = name.split("/")
    if (folder === "openstudio" && file && !rest.length && safe.test(file)) paths.push(path.join(QWEN_DIR, "input", folder, file))
  }
  for (const output of files.outputs ?? []) {
    if (output.subfolder === "openstudio" && safe.test(output.filename)) {
      paths.push(path.join(QWEN_DIR, "output", "openstudio", output.filename))
    }
  }
  await Promise.all(paths.map((file) => rm(file, { force: true })))
}

/** Stops the Qwen server this app started, by its PID. Anything else is left alone. */
export async function stopQwen() {
  const record = await readPid()
  if (!record) return false
  if (!(await isOurServer(record.pid))) {
    await rm(pidFile(), { force: true })
    return false
  }
  process.kill(record.pid, "SIGTERM")
  for (let i = 0; i < 30 && (await isOurServer(record.pid)); i++) await sleep(500)
  if (await isOurServer(record.pid)) process.kill(record.pid, "SIGKILL")
  await rm(pidFile(), { force: true })
  log.info("Stopped the Qwen ComfyUI", { pid: record.pid })
  return true
}

export type QwenEdit = {
  /** ComfyUI input names (uploaded to the Qwen server): the frame, then 0-2 references. */
  image: string
  refs: string[]
  prompt: string
  seed: number
  megapixels?: number
  steps?: number
  name: string
}

/** Which optional nodes/inputs the Qwen ComfyUI has (qwen_edit.py checks the same two). */
export async function qwenFeatures() {
  const [multiRef, scale] = await Promise.all([
    objectInfo("FluxKontextMultiReferenceLatentMethod", QWEN_URL).catch(() => undefined),
    objectInfo("ImageScaleToTotalPixels", QWEN_URL).catch(() => undefined),
  ])
  return {
    multiRef: Boolean(multiRef),
    resolutionSteps: JSON.stringify(scale ?? {}).includes("resolution_steps"),
  }
}

/** The edit graph of ~/turtle-snow/qwen_edit.py (image 1 at 1 MP, references at 0.6 MP, 4 steps). */
export function buildQwenEditGraph(edit: QwenEdit, features: { multiRef: boolean; resolutionSteps: boolean }) {
  const g: Graph = {
    "1": { class_type: "UnetLoaderGGUF", inputs: { unet_name: QWEN_FILES.unet } },
    "2": {
      class_type: "LoraLoaderModelOnly",
      inputs: { model: ["1", 0], strength_model: 1.0, lora_name: QWEN_FILES.lora },
    },
    "3": { class_type: "ModelSamplingAuraFlow", inputs: { model: ["2", 0], shift: 3.1 } },
    "4": { class_type: "CLIPLoader", inputs: { clip_name: QWEN_FILES.clip, type: "qwen_image" } },
    "5": { class_type: "VAELoader", inputs: { vae_name: QWEN_FILES.vae } },
    "6": { class_type: "LoadImage", inputs: { image: edit.image } },
    "7": {
      class_type: "ImageScaleToTotalPixels",
      inputs: { image: ["6", 0], upscale_method: "lanczos", megapixels: edit.megapixels ?? 1.0 },
    },
    "8": {
      class_type: "TextEncodeQwenImageEditPlus",
      inputs: { clip: ["4", 0], vae: ["5", 0], prompt: edit.prompt, image1: ["7", 0] },
    },
    "9": {
      class_type: "TextEncodeQwenImageEditPlus",
      inputs: { clip: ["4", 0], vae: ["5", 0], prompt: "", image1: ["7", 0] },
    },
    "10": {
      class_type: "FluxKontextMultiReferenceLatentMethod",
      inputs: { conditioning: ["8", 0], reference_latents_method: "index_timestep_zero" },
    },
    "11": {
      class_type: "FluxKontextMultiReferenceLatentMethod",
      inputs: { conditioning: ["9", 0], reference_latents_method: "index_timestep_zero" },
    },
    "12": { class_type: "VAEEncode", inputs: { pixels: ["7", 0], vae: ["5", 0] } },
    "13": {
      class_type: "KSampler",
      inputs: {
        model: ["3", 0],
        positive: ["10", 0],
        negative: ["11", 0],
        latent_image: ["12", 0],
        seed: edit.seed,
        steps: edit.steps ?? 4,
        cfg: 1.0,
        sampler_name: "euler",
        scheduler: "simple",
        denoise: 1.0,
      },
    },
    "14": { class_type: "VAEDecode", inputs: { samples: ["13", 0], vae: ["5", 0] } },
    "15": {
      class_type: "SaveImage",
      inputs: { images: ["14", 0], filename_prefix: `openstudio/${edit.name}` },
    },
  }
  const scaleIds: string[] = ["7"]
  edit.refs.slice(0, 2).forEach((ref, index) => {
    const load = String(16 + index * 2)
    const scale = String(17 + index * 2)
    g[load] = { class_type: "LoadImage", inputs: { image: ref } }
    g[scale] = {
      class_type: "ImageScaleToTotalPixels",
      inputs: { image: [load, 0], upscale_method: "lanczos", megapixels: 0.6 },
    }
    g["8"].inputs[`image${index + 2}`] = [scale, 0]
    g["9"].inputs[`image${index + 2}`] = [scale, 0]
    scaleIds.push(scale)
  })
  // Older ComfyUI builds lack these; qwen_edit.py adapts the same way.
  if (!features.multiRef) {
    g["13"].inputs.positive = ["8", 0]
    g["13"].inputs.negative = ["9", 0]
    delete g["10"]
    delete g["11"]
  }
  if (features.resolutionSteps) {
    for (const id of scaleIds) g[id].inputs.resolution_steps = 16
  }
  return g
}

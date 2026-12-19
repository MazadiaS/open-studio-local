import { asc, eq } from "drizzle-orm"

import {
  dimensions,
  isTwoPass,
  RESOLUTION_LABELS,
  twoPassSizes,
  type AspectRatio,
  type Resolution,
} from "@/lib/catalog"
import { getDb, schema } from "@/lib/db"
import type { GenerationRow } from "@/lib/db/schema"
import { completeGeneration, failGeneration } from "@/lib/generations"
import {
  buildH3Graph,
  dequeue,
  freeIfIdle,
  promptState,
  readOutput,
  submit,
  uploadImage,
  watchProgress,
  type H3Request,
} from "@/lib/local/comfy"
import { log } from "@/lib/local/log"
import { cinemaPrompt, lipsyncPrompt, marketingPrompt, videoPrompt } from "@/lib/local/prompts"
import { interpolationStep, LATENT_UPSCALER, latentUpscaler } from "@/lib/local/quality"
import { cropVideo } from "@/lib/local/crop"
import { clearStep, setStep } from "@/lib/local/steps"
import { listObjects, readObject, deleteObject, UPLOADS_ROOT, UPLOAD_TTL_MS } from "@/lib/storage"

/**
 * The local stand-in for upstream's Trigger.dev tasks. One loop per server
 * process takes the oldest pending generation, runs it on ComfyUI and stores
 * the result. The ComfyUI prompt id is saved in `run_id`, so after a restart
 * the job is picked up where it was (still queued, running or finished in
 * ComfyUI), or submitted again if ComfyUI lost it. Closing the tab changes
 * nothing: the browser only reads rows.
 */

/** Kinds that have a local model. The route refuses the rest. */
export const LOCAL_KINDS = ["video", "cinema", "lipsync", "marketing"] as const

const CLIENT_ID = "openstudio-local"
const IDLE_POLL_MS = 3000
const STATUS_POLL_MS = 3000
/** Wall-clock limit on one clip, waiting for other people's jobs included. */
const JOB_TIMEOUT_MS = 90 * 60 * 1000
/** 1080p two-pass may take up to ~2 hours on the 3060 by itself. */
const TWO_PASS_TIMEOUT_MS = 4 * 60 * 60 * 1000
const SWEEP_EVERY_MS = 60 * 60 * 1000
/** Unload ComfyUI's models after our last job so other projects get the RAM back. */
const FREE_AFTER_JOB = process.env.OPENSTUDIO_FREE_AFTER_JOB !== "0"

/** Which ComfyUI node class is running, as words for the browser. */
const NODE_STEPS: Record<string, string> = {
  UNETLoader: "Loading the video model",
  LoraLoaderModelOnly: "Loading the video model",
  CLIPLoader: "Loading the text encoder",
  VAELoader: "Loading the decoders",
  LoadImage: "Reading your frames",
  ImageScale: "Reading your frames",
  MiniMaxH3ImageToVideo: "Reading the prompt",
  SamplerCustomAdvanced: "Generating",
  VAEDecode: "Decoding the video",
  VAEDecodeTiled: "Decoding the video",
  LatentUpscaleModelLoader: "Loading the upscaler",
  LTXVSeparateAVLatent: "Decoding the video",
  VAEDecodeAudio: "Decoding the sound",
  FrameInterpolate: "Smoothing motion",
  CreateVideo: "Saving",
  SaveVideo: "Saving",
}

class RemovedError extends Error {}

/** ComfyUI forgot our prompt: it restarted while the clip was queued or running. */
class LostError extends Error {
  constructor() {
    super(
      "Lost: ComfyUI restarted while this clip was queued or running (it may have run out of memory). Try again."
    )
  }
}

class Worker {
  private wakeUp?: () => void
  private lastSweep = 0
  /** Our prompt id → its graph, so websocket node ids can be named. */
  private running?: {
    promptId: string
    generationId: string
    graph: ReturnType<typeof buildH3Graph>
    /** The titled stage that is sampling ("Generating", "Refining at full size"). */
    phase?: string
  }

  start() {
    watchProgress(CLIENT_ID, (event) => {
      const job = this.running
      if (!job || (event.promptId && event.promptId !== job.promptId)) return
      if (event.node) {
        const entry = job.graph[event.node]
        if (entry?._meta?.title) job.phase = entry._meta.title
        const step = entry?._meta?.title ?? NODE_STEPS[entry?.class_type ?? ""]
        if (step) setStep(job.generationId, step)
      }
      if (event.value !== undefined && event.max) {
        setStep(job.generationId, `${job.phase ?? "Generating"} · step ${event.value}/${event.max}`)
      }
    })
    void this.loop()
  }

  /** Called when a generation is created, so it starts without waiting a tick. */
  wake() {
    this.wakeUp?.()
  }

  private async loop() {
    for (;;) {
      try {
        await this.tick()
      } catch (error) {
        log.error("Worker tick failed", { error })
      }
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, IDLE_POLL_MS)
        this.wakeUp = () => {
          clearTimeout(timer)
          resolve()
        }
      })
    }
  }

  private async tick() {
    if (Date.now() - this.lastSweep > SWEEP_EVERY_MS) {
      this.lastSweep = Date.now()
      await sweepUploads().catch((error) => log.warn("Sweeping uploads failed", { error }))
    }

    const [row] = await getDb()
      .select()
      .from(schema.generations)
      .where(eq(schema.generations.status, "pending"))
      .orderBy(asc(schema.generations.createdAt))
      .limit(1)
    if (!row) return

    await this.run(row)

    if (FREE_AFTER_JOB && !(await hasPending())) {
      const freed = await freeIfIdle().catch(() => false)
      if (freed) log.info("Unloaded ComfyUI models after the last job")
    }
  }

  private async run(row: GenerationRow) {
    const started = Date.now()
    try {
      if (row.removedAt && !row.runId) throw new RemovedError()
      setStep(row.id, "Preparing")
      const request = await buildRequest(row)
      const graph = buildH3Graph(request)

      // An app restart finds the prompt it had already queued. If ComfyUI no
      // longer knows it, ComfyUI restarted (its history lives in memory), maybe
      // because a job ran out of memory: fail it rather than send it again.
      let promptId = row.runId?.startsWith("comfy:") ? row.runId.slice(6) : undefined
      if (promptId && (await promptState(promptId)).state === "missing") throw new LostError()
      if (!promptId) {
        promptId = await submit(graph, CLIENT_ID)
        await getDb()
          .update(schema.generations)
          .set({ runId: `comfy:${promptId}` })
          .where(eq(schema.generations.id, row.id))
        log.info("Submitted to ComfyUI", {
          generation: row.id,
          promptId,
          kind: row.kind,
          size: `${request.width}x${request.height}`,
          ...(request.upscale && {
            twoPass: `${request.upscale.full.width}x${request.upscale.full.height} → ${request.output?.width}x${request.output?.height}`,
          }),
          seconds: request.seconds,
        })
      }
      this.running = { promptId, generationId: row.id, graph }

      const files = await this.waitFor(
        row.id,
        promptId,
        request.upscale ? TWO_PASS_TIMEOUT_MS : JOB_TIMEOUT_MS
      )
      setStep(row.id, "Saving")
      const video = files.find((file) => file.filename.endsWith(".mp4")) ?? files[0]
      if (!video) throw new Error("ComfyUI finished without a video file.")
      let body: Uint8Array = await readOutput(video)
      if (request.upscale && request.output) {
        setStep(row.id, "Cropping to 1080p")
        body = await cropVideo(body, request.upscale.full, request.output)
      }
      await completeGeneration(row, [{ body, contentType: "video/mp4" }])
      log.info("Generation completed", {
        generation: row.id,
        promptId,
        seconds: Math.round((Date.now() - started) / 1000),
        bytes: body.length,
      })
    } catch (error) {
      if (error instanceof RemovedError) {
        await getDb().delete(schema.generations).where(eq(schema.generations.id, row.id))
        log.info("Dropped a generation removed before it ran", { generation: row.id })
      } else {
        const message = error instanceof Error ? error.message : "The generation failed."
        if (error instanceof LostError) log.warn("ComfyUI lost the prompt", { generation: row.id })
        log.error("Generation failed", { generation: row.id, error: message })
        await failGeneration(row.id, message)
      }
    } finally {
      this.running = undefined
      clearStep(row.id)
    }
  }

  /** Follows our prompt until ComfyUI has the result. */
  private async waitFor(generationId: string, promptId: string, timeoutMs: number) {
    const deadline = Date.now() + timeoutMs
    while (Date.now() < deadline) {
      const state = await promptState(promptId).catch((error) => {
        log.warn("ComfyUI status check failed", { error })
        return undefined
      })

      if (state?.state === "done") return state.files
      if (state?.state === "failed") throw new Error(state.error)
      if (state?.state === "missing") throw new LostError()
      if (state?.state === "queued") {
        // The member removed it before it started: take ours off the queue.
        if (await isRemoved(generationId)) {
          await dequeue(promptId)
          throw new RemovedError()
        }
        setStep(
          generationId,
          state.ahead > 0
            ? `Waiting for the GPU (${state.ahead} ${state.ahead === 1 ? "job" : "jobs"} ahead)`
            : "Starting"
        )
      }
      await new Promise((resolve) => setTimeout(resolve, STATUS_POLL_MS))
    }
    throw new Error("The generation timed out.")
  }
}

async function hasPending() {
  const rows = await getDb()
    .select({ id: schema.generations.id })
    .from(schema.generations)
    .where(eq(schema.generations.status, "pending"))
    .limit(1)
  return rows.length > 0
}

async function isRemoved(id: string) {
  const [row] = await getDb()
    .select({ removedAt: schema.generations.removedAt })
    .from(schema.generations)
    .where(eq(schema.generations.id, id))
  return !row || Boolean(row.removedAt)
}

/** Copies a stored upload into ComfyUI's input folder. */
async function frameFor(key: string) {
  const extension = key.split(".").pop() ?? "png"
  const type = extension === "jpg" ? "image/jpeg" : `image/${extension}`
  return uploadImage(await readObject(key), key.split("/").pop()!, type)
}

type Size = { width: number; height: number }

/** An H3 request plus what the worker does after ComfyUI: the 1080p crop. */
type ClipRequest = H3Request & { output?: Size }

/** The clip size; for 1080p, the half-size pass plus the upscale plan. */
async function sizeFor(
  resolution: Resolution,
  aspectRatio: AspectRatio
): Promise<Pick<ClipRequest, "width" | "height" | "upscale" | "output">> {
  if (!isTwoPass(resolution)) return dimensions(resolution, aspectRatio)
  const model = await latentUpscaler()
  if (!model) {
    throw new Error(
      `${RESOLUTION_LABELS[resolution]} needs the H3 latent upscaler (${LATENT_UPSCALER} in ComfyUI's models/latent_upscale_models/), which is not installed.`
    )
  }
  const { first, full, output } = twoPassSizes(resolution, aspectRatio)
  return { ...first, upscale: { model, full }, output }
}

/** Turns a generation's settings into one H3 clip request. */
async function buildRequest(row: GenerationRow): Promise<ClipRequest> {
  const settings = row.settings
  const seed = Math.floor(Math.random() * 2 ** 31)
  const base = { seed, name: row.id, interpolate: await interpolationStep() }

  switch (settings.kind) {
    case "video": {
      if (settings.enhance) log.info("Enhance is on but there is no local LLM; using the prompt as written")
      return {
        ...base,
        ...(await sizeFor(settings.resolution, settings.aspectRatio)),
        prompt: videoPrompt(settings),
        seconds: settings.duration,
        audio: settings.audio,
        firstFrame: settings.startFrame && (await frameFor(settings.startFrame)),
        lastFrame: settings.endFrame && (await frameFor(settings.endFrame)),
      }
    }
    case "cinema":
      return {
        ...base,
        ...(await sizeFor(settings.resolution, settings.aspectRatio)),
        prompt: cinemaPrompt(settings),
        seconds: settings.duration,
        audio: settings.audio,
        firstFrame: settings.startFrame && (await frameFor(settings.startFrame)),
      }
    case "lipsync":
      return {
        ...base,
        ...(await sizeFor(settings.resolution, settings.aspectRatio)),
        prompt: lipsyncPrompt(settings),
        seconds: settings.duration,
        audio: true,
        firstFrame: await frameFor(settings.portrait),
      }
    case "marketing":
      return {
        ...base,
        ...(await sizeFor(settings.resolution, settings.aspectRatio)),
        prompt: marketingPrompt(settings),
        seconds: settings.duration,
        audio: true,
        firstFrame: await frameFor(settings.products[0]),
      }
    default:
      throw new Error(
        `${settings.kind} needs a model that is not installed on this PC (see MODELS.md).`
      )
  }
}

/** Upstream's sweep-uploads task: references are kept for a day. */
async function sweepUploads() {
  const expired = Date.now() - UPLOAD_TTL_MS
  for (const object of await listObjects(UPLOADS_ROOT)) {
    if (object.modifiedAt.getTime() < expired) await deleteObject(object.key)
  }
}

const globalForWorker = globalThis as { __worker?: Worker }

/** Starts the one worker of this process. */
export function startWorker() {
  if (globalForWorker.__worker) return
  globalForWorker.__worker = new Worker()
  globalForWorker.__worker.start()
  log.info("Generation worker started")
}

export function wakeWorker() {
  globalForWorker.__worker?.wake()
}

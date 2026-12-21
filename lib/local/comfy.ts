/**
 * The ComfyUI on this PC (shared with other projects): its HTTP API only.
 * The H3 graph is a port of ~/h3-study/h3run.py, itself flattened from
 * ComfyUI's bundled `video_minimax_h3_t2v` template with the turbo LoRA on.
 */

export const COMFY_URL = process.env.COMFYUI_URL ?? "http://127.0.0.1:8188"

/** The H3 files installed in ComfyUI's model folders. */
export const H3_FILES = {
  unet: "minimax_h3_fl2va_pruned_w6a8.safetensors",
  lora: "minimax_h3_fl2v_turbo_8step_v1.0_comfyui_bf16.safetensors",
  textEncoder: "qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors",
  videoVae: "minimax_h3_video_vae_int8_convrot.safetensors",
  audioVae: "minimax_h3_audio_vae_fp32.safetensors",
}

/** ComfyUI's subfolder for everything this app uploads or saves. */
const SUBFOLDER = "openstudio"

/** Frames for a length in seconds, on H3's 17k+5 grid at 24 fps (5 s → 124). */
export function frameCount(seconds: number) {
  const n = Math.max(5, Math.round(seconds * 24))
  return n + ((((5 - (n % 17)) % 17) + 17) % 17)
}

export type H3Request = {
  prompt: string
  width: number
  height: number
  seconds: number
  /** Exact length in frames (already on the 17k+5 grid); overrides `seconds`. */
  frames?: number
  seed: number
  steps?: number
  /** Sound on: decode H3's audio latent into the clip. */
  audio: boolean
  /** ComfyUI input names (from `uploadImage`) of pinned frames. */
  firstFrame?: string
  lastFrame?: string
  /**
   * Sound H3 follows (MiniMaxH3AddGuide): an input file name from
   * `uploadImage` and the frame it starts at. Scene Remake passes the
   * original shot's sound, so the new characters speak its lines in time.
   */
  guide?: { audio: string; frameIdx: number }
  /** ModelAttentionBackend choice, e.g. "comfy kitchen attention" (as h3_run.py). */
  attention?: string
  /** Optional post steps, only when their models are installed. */
  interpolate?: { model: string; multiplier: number }
  /**
   * 1080p two-pass: `width`x`height` is the first (half-size) pass; the latent
   * upscaler takes it to `full` and a short refine runs there. Built as two
   * ComfyUI jobs (buildTwoPassJobA/B); the worker crops to the delivery size
   * with ffmpeg afterwards.
   */
  upscale?: {
    model: string
    full: { width: number; height: number }
  }
  /** File name prefix inside ComfyUI's output folder. */
  name: string
}

export type Graph = Record<
  string,
  { class_type: string; inputs: Record<string, unknown>; _meta?: { title: string } }
>

/**
 * The 1080p refine, as in ~/open-studio-local/hd1080/hd1080_split.py: 3 steps
 * from sigma 0.9035 with euler, from the upscaler author's example workflow
 * (LBH-123-AI/Minimax_h3_latent_Upscaler).
 */
export const REFINE_SIGMAS = "0.9035, 0.6316, 0.3158, 0.0"
export const REFINE_SAMPLER = "euler"

type Size = { width: number; height: number }
type Node = (class_type: string, inputs: Record<string, unknown>, title?: string) => string

/** An empty API-format graph and its node adder (a title becomes a progress step). */
function graphBuilder() {
  const graph: Graph = {}
  let next = 1
  const node: Node = (class_type, inputs, title) => {
    const id = String(next++)
    graph[id] = { class_type, inputs, ...(title && { _meta: { title } }) }
    return id
  }
  return { graph, node }
}

/** Loaders, prompt (and pinned frames) and H3's first pass at the request's size. */
function firstPass(request: H3Request, node: Node) {
  const unet = node("UNETLoader", { unet_name: H3_FILES.unet, weight_dtype: "default" })
  let model = node("LoraLoaderModelOnly", {
    model: [unet, 0],
    lora_name: H3_FILES.lora,
    strength_model: 1.0,
  })
  if (request.attention) {
    model = node("ModelAttentionBackend", { model: [model, 0], attention: request.attention })
  }
  const clip = node("CLIPLoader", {
    clip_name: H3_FILES.textEncoder,
    type: "minimax",
    device: "default",
  })
  const vae = node("VAELoader", { vae_name: H3_FILES.videoVae })
  const audioVae = node("VAELoader", { vae_name: H3_FILES.audioVae })
  const guideAudio = request.guide && node("LoadAudio", { audio: request.guide.audio })

  // Pinned frames are cropped to the clip's shape first.
  const frame = (image: string, size: Size) =>
    node("ImageScale", {
      image: [node("LoadImage", { image }), 0],
      upscale_method: "lanczos",
      width: size.width,
      height: size.height,
      crop: "center",
    })

  // The prompt (and pinned frames) for H3 at one size.
  const conditionAt = (size: Size) =>
    node("MiniMaxH3ImageToVideo", {
      clip: [clip, 0],
      vae: [vae, 0],
      prompt: request.prompt,
      width: size.width,
      height: size.height,
      length: request.frames ?? frameCount(request.seconds),
      ...(request.firstFrame && { first_frame: [frame(request.firstFrame, size), 0] }),
      ...(request.lastFrame && { last_frame: [frame(request.lastFrame, size), 0] }),
    })

  // With a sound guide, the positive conditioning carries it, in every pass at
  // the same frame (as ~/reel-match-h3/h3_run.py); the latent is unchanged.
  const guided = (conditioning: string, latent: [string, number]): [string, number] =>
    guideAudio
      ? [
          node("MiniMaxH3AddGuide", {
            positive: [conditioning, 0],
            audio_vae: [audioVae, 0],
            latent,
            audio: [guideAudio, 0],
            frame_idx: request.guide!.frameIdx,
          }),
          0,
        ]
      : [conditioning, 0]

  const conditioning = conditionAt({ width: request.width, height: request.height })
  const sampled = node(
    "SamplerCustomAdvanced",
    {
      noise: [node("RandomNoise", { noise_seed: request.seed }), 0],
      guider: [
        node("BasicGuider", { model: [model, 0], conditioning: guided(conditioning, [conditioning, 1]) }),
        0,
      ],
      sampler: [node("KSamplerSelect", { sampler_name: "res_multistep" }), 0],
      sigmas: [
        node("BasicScheduler", {
          model: [model, 0],
          scheduler: "simple",
          steps: request.steps ?? 8,
          denoise: 1.0,
        }),
        0,
      ],
      latent_image: [conditioning, 1],
    },
    "Generating"
  )
  return { model, vae, audioVae, conditionAt, guided, sampled }
}

/** The API-format graph for one H3 clip at 480p or 768p (one job, decoded in it). */
export function buildH3Graph(request: H3Request): Graph {
  const { graph, node } = graphBuilder()
  const { vae, audioVae, sampled } = firstPass(request, node)

  let images = node("VAEDecode", { samples: [sampled, 0], vae: [vae, 0] })
  let fps = 24
  if (request.interpolate) {
    images = node("FrameInterpolate", {
      interp_model: [
        node("FrameInterpolationModelLoader", { model_name: request.interpolate.model }),
        0,
      ],
      images: [images, 0],
      multiplier: request.interpolate.multiplier,
    })
    fps *= request.interpolate.multiplier
  }

  const video = node("CreateVideo", {
    images: [images, 0],
    fps,
    ...(request.audio && {
      audio: [node("VAEDecodeAudio", { samples: [sampled, 0], vae: [audioVae, 0] }), 0],
    }),
  })
  node("SaveVideo", {
    video: [video, 0],
    filename_prefix: `${SUBFOLDER}/${request.name}`,
    format: "auto",
    // Dynamic combo input: the codec is keyed under its format (as in h3run.py).
    "format.codec": "auto",
  })
  return graph
}

/**
 * One H3 clip decoded in the same job, the way ~/reel-match-h3/h3_run.py
 * --draft-only does it (Scene Remake's "match source" size): first pass,
 * LTXVSeparateAVLatent, tiled video decode (512/64, 32-frame tiles), sound
 * decode, CreateVideo at 24 fps. With a first frame and a sound guide this is
 * the same 20-node graph as h3_run.py plus one ImageScale that fits the
 * keyframe to the clip size (h3_run.py was given frames already at size).
 */
export function buildH3DraftGraph(request: H3Request): Graph {
  const { graph, node } = graphBuilder()
  const { vae, audioVae, sampled } = firstPass(request, node)
  const parts = node("LTXVSeparateAVLatent", { av_latent: [sampled, 0] })
  const images = node(
    "VAEDecodeTiled",
    {
      samples: [parts, 0],
      vae: [vae, 0],
      tile_size: 512,
      overlap: 64,
      temporal_size: 32,
      temporal_overlap: 8,
    },
    "Decoding the video"
  )
  const video = node("CreateVideo", {
    images: [images, 0],
    fps: 24.0,
    ...(request.audio && {
      audio: [node("VAEDecodeAudio", { samples: [parts, 1], vae: [audioVae, 0] }), 0],
    }),
  })
  node("SaveVideo", {
    video: [video, 0],
    filename_prefix: `${SUBFOLDER}/${request.name}`,
    format: "auto",
    "format.codec": "auto",
  })
  return graph
}

/**
 * 1080p, job A of two (port of ~/open-studio-local/hd1080/hd1080_split.py):
 * half-size pass → H3 latent upscaler → 3-step refine at full size. Nothing is
 * decoded to pixels here: the video latent is saved as a .latent file and the
 * sound as FLAC, so the decode (job B) can run with only the VAE in memory —
 * one job holding the text encoder, the model and a 1080p decode was
 * OOM-killed on this PC (2026-12-19, even with 32-frame tiles).
 */
export function buildTwoPassJobA(request: H3Request & { upscale: NonNullable<H3Request["upscale"]> }) {
  const { graph, node } = graphBuilder()
  const { model, audioVae, conditionAt, guided, sampled } = firstPass(request, node)
  const { full } = request.upscale

  // H3's latent upscaler resizes the video part; the audio passes through.
  const upscaled = node(
    "MiniMaxH3LatentUpscaleWithModel",
    {
      model: [node("LatentUpscaleModelLoader", { model_name: request.upscale.model }), 0],
      samples: [sampled, 0],
      width: full.width,
      height: full.height,
    },
    "Upscaling"
  )
  // Short refine at full size, conditioned at that size (pinned frames and the
  // sound guide too). Built in this order so a graph without a guide keeps the
  // node ids it had before guides existed.
  const guidedAtFull = () => {
    const conditioning = conditionAt(full)
    return guided(conditioning, [conditioning, 1])
  }
  const refined = node(
    "SamplerCustomAdvanced",
    {
      noise: [node("RandomNoise", { noise_seed: request.seed + 1 }), 0],
      guider: [node("BasicGuider", { model: [model, 0], conditioning: guidedAtFull() }), 0],
      sampler: [node("KSamplerSelect", { sampler_name: REFINE_SAMPLER }), 0],
      sigmas: [node("ManualSigmas", { sigmas: REFINE_SIGMAS }), 0],
      latent_image: [upscaled, 0],
    },
    "Refining at full size"
  )
  const parts = node("LTXVSeparateAVLatent", { av_latent: [refined, 0] })
  node(
    "SaveLatent",
    { samples: [parts, 0], filename_prefix: `${SUBFOLDER}/${request.name}_v` },
    "Saving the latent"
  )
  if (request.audio) {
    node(
      "SaveAudio",
      {
        audio: [node("VAEDecodeAudio", { samples: [parts, 1], vae: [audioVae, 0] }), 0],
        filename_prefix: `${SUBFOLDER}/${request.name}_a`,
      },
      "Saving the sound"
    )
  }
  return graph
}

/**
 * 1080p, job B of two: the saved video latent (copied into ComfyUI's input
 * folder, where LoadLatent looks) decoded in 32-frame tiles with only the
 * video VAE loaded, into a silent clip at full size (1920x1088).
 */
export function buildTwoPassJobB(latent: string, name: string) {
  const { graph, node } = graphBuilder()
  const vae = node("VAELoader", { vae_name: H3_FILES.videoVae })
  const images = node(
    "VAEDecodeTiled",
    {
      samples: [node("LoadLatent", { latent }), 0],
      vae: [vae, 0],
      tile_size: 512,
      overlap: 64,
      temporal_size: 32,
      temporal_overlap: 8,
    },
    "Decoding at 1080p"
  )
  node("SaveVideo", {
    video: [node("CreateVideo", { images: [images, 0], fps: 24 }), 0],
    filename_prefix: `${SUBFOLDER}/${name}_silent`,
    format: "auto",
    "format.codec": "auto",
  })
  return graph
}

/**
 * Every call takes an optional server address: the shared H3 ComfyUI by
 * default, or another ComfyUI (Scene Remake's Qwen-Image-Edit one on :8190).
 */
async function call<T>(path: string, init?: RequestInit, base = COMFY_URL): Promise<T> {
  const response = await fetch(base + path, {
    ...init,
    signal: AbortSignal.timeout(60_000),
  })
  if (!response.ok) {
    const detail = await response.text().catch(() => "")
    throw new ComfyError(`ComfyUI ${path} answered ${response.status}: ${detail.slice(0, 600)}`)
  }
  return response.json() as Promise<T>
}

export class ComfyError extends Error {}

/** Puts an image into ComfyUI's input folder; returns the name LoadImage takes. */
export async function uploadImage(
  body: Uint8Array,
  fileName: string,
  contentType: string,
  base = COMFY_URL
) {
  const form = new FormData()
  form.append("image", new Blob([new Uint8Array(body)], { type: contentType }), fileName)
  form.append("subfolder", SUBFOLDER)
  form.append("overwrite", "true")
  const result = await call<{ name: string; subfolder?: string }>(
    "/upload/image",
    { method: "POST", body: form },
    base
  )
  return result.subfolder ? `${result.subfolder}/${result.name}` : result.name
}

/** Queues a graph; returns its prompt id. */
export async function submit(graph: Graph, clientId: string, base = COMFY_URL) {
  const result = await call<{ prompt_id: string; node_errors?: unknown }>(
    "/prompt",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: graph, client_id: clientId }),
    },
    base
  )
  return result.prompt_id
}

type QueueEntry = [number, string, ...unknown[]]
type Queue = { queue_running: QueueEntry[]; queue_pending: QueueEntry[] }

export async function getQueue(base = COMFY_URL) {
  return call<Queue>("/queue", undefined, base)
}

export type OutputFile = {
  filename: string
  subfolder: string
  type: string
  /** The history field it came in: videos/images/gifs, latents (SaveLatent), audio (SaveAudio). */
  field?: string
}
const OUTPUT_FIELDS = ["videos", "images", "gifs", "latents", "audio"]
type HistoryEntry = {
  status: { status_str?: string; completed?: boolean; messages?: [string, Record<string, unknown>][] }
  outputs: Record<string, Record<string, OutputFile[] | unknown>>
}

export type PromptState =
  | { state: "done"; files: OutputFile[] }
  | { state: "failed"; error: string }
  | { state: "running" }
  | { state: "queued"; ahead: number }
  | { state: "missing" }

/** Where a prompt is: finished (with its files), running, queued, or gone. */
export async function promptState(promptId: string, base = COMFY_URL): Promise<PromptState> {
  const state = await lookup(promptId, base)
  if (state.state !== "missing") return state
  // A prompt that just finished leaves the queue before /history has it;
  // look once more before calling it lost.
  await new Promise((resolve) => setTimeout(resolve, 2000))
  return lookup(promptId, base)
}

async function lookup(promptId: string, base: string): Promise<PromptState> {
  const history = await call<Record<string, HistoryEntry>>(`/history/${promptId}`, undefined, base)
  const entry = history[promptId]
  if (entry) {
    const failure = entry.status.messages?.find(
      ([type]) => type === "execution_error" || type === "execution_interrupted"
    )
    if (failure || entry.status.status_str === "error") {
      const detail = failure?.[1] ?? {}
      const message =
        (detail.exception_message as string | undefined)?.trim() ??
        (failure?.[0] === "execution_interrupted" ? "Interrupted in ComfyUI." : "ComfyUI reported an error.")
      return { state: "failed", error: `${detail.node_type ?? "ComfyUI"}: ${message}`.slice(0, 500) }
    }
    const files = Object.values(entry.outputs).flatMap((output) =>
      OUTPUT_FIELDS.flatMap((field) =>
        ((output[field] as OutputFile[] | undefined) ?? []).map((file) => ({ ...file, field }))
      )
    )
    return { state: "done", files }
  }

  const queue = await getQueue(base)
  if (queue.queue_running.some((item) => item[1] === promptId)) return { state: "running" }
  const pending = [...queue.queue_pending].sort((a, b) => a[0] - b[0])
  const index = pending.findIndex((item) => item[1] === promptId)
  if (index >= 0) return { state: "queued", ahead: index + queue.queue_running.length }
  return { state: "missing" }
}

/** Reads one output file through /view. */
export async function readOutput(file: OutputFile, base = COMFY_URL) {
  const query = new URLSearchParams({
    filename: file.filename,
    subfolder: file.subfolder,
    type: file.type,
  })
  const response = await fetch(`${base}/view?${query}`, {
    signal: AbortSignal.timeout(120_000),
  })
  if (!response.ok) throw new ComfyError(`Reading ${file.filename} failed with ${response.status}.`)
  return new Uint8Array(await response.arrayBuffer())
}

/** Removes one of OUR prompts from the queue (never someone else's). */
export async function dequeue(promptId: string, base = COMFY_URL) {
  await call(
    "/queue",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ delete: [promptId] }),
    },
    base
  ).catch(() => undefined)
}

/** Unloads models to give RAM back, only when nothing is queued. */
export async function freeIfIdle(base = COMFY_URL) {
  const queue = await getQueue(base)
  if (queue.queue_running.length || queue.queue_pending.length) return false
  await call(
    "/free",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ unload_models: true, free_memory: true }),
    },
    base
  ).catch(() => undefined)
  return true
}

/**
 * Stops one of OUR prompts while it runs: only when ComfyUI's running entry
 * is that prompt id, and the interrupt names it (ComfyUI ignores a targeted
 * interrupt for any other prompt). Never touches someone else's job.
 */
export async function interruptOurs(promptId: string, base = COMFY_URL) {
  const queue = await getQueue(base)
  if (!queue.queue_running.some((item) => item[1] === promptId)) return false
  await call(
    "/interrupt",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt_id: promptId }),
    },
    base
  ).catch(() => undefined)
  return true
}

/** Model files a loader node offers, e.g. what is in `frame_interpolation/`. */
export async function loaderOptions(nodeClass: string, input: string, base = COMFY_URL) {
  try {
    const info = await call<Record<string, { input: { required: Record<string, unknown[]> } }>>(
      `/object_info/${nodeClass}`,
      undefined,
      base
    )
    const spec = info[nodeClass]?.input.required[input]
    // Old style: [[...options]]; new style: ["COMBO", { options: [...] }]
    if (Array.isArray(spec?.[0])) return spec[0] as string[]
    const options = (spec?.[1] as { options?: string[] } | undefined)?.options
    return options ?? []
  } catch {
    return []
  }
}

/** A node's definition, or undefined when this ComfyUI does not have the node. */
export async function objectInfo(nodeClass: string, base = COMFY_URL) {
  const info = await call<Record<string, unknown>>(`/object_info/${nodeClass}`, undefined, base)
  return info[nodeClass] as
    | { input: { required?: Record<string, unknown>; optional?: Record<string, unknown> } }
    | undefined
}

/**
 * Live progress from ComfyUI's websocket for our client id: the node that
 * is running and the sampler's step. Best effort; polling is the backbone.
 */
export function watchProgress(
  clientId: string,
  onEvent: (event: { promptId?: string; node?: string; value?: number; max?: number }) => void
) {
  let socket: WebSocket | undefined
  let closed = false
  const open = () => {
    if (closed) return
    try {
      socket = new WebSocket(`${COMFY_URL.replace(/^http/, "ws")}/ws?clientId=${clientId}`)
    } catch {
      return
    }
    socket.onmessage = (message) => {
      if (typeof message.data !== "string") return
      try {
        const { type, data } = JSON.parse(message.data)
        if (type === "executing") onEvent({ promptId: data?.prompt_id, node: data?.node ?? undefined })
        if (type === "progress") onEvent({ promptId: data?.prompt_id, value: data?.value, max: data?.max })
      } catch {
        // Not ours to understand.
      }
    }
    socket.onclose = () => {
      if (!closed) setTimeout(open, 5000)
    }
    // A close event always follows an error. Closing here as well recursed
    // until the stack overflowed (uncaughtException) whenever the socket
    // could not connect: ComfyUI down, restarting, or without /ws.
    socket.onerror = () => undefined
  }
  open()
  return () => {
    closed = true
    socket?.close()
  }
}

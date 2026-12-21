import type { Graph } from "@/lib/local/comfy"

/**
 * Recast's ComfyUI API graphs for the :8190 server: a node-for-node port of
 * ~/open-studio-local/swap/engines.py (modes mask, swap, restyle, upscale),
 * the runner that validated them on the RTX 3060. Same node classes, same
 * inputs, nodes created in the same order (so the ids match), and the same
 * defaults. Keep the two in step: `scripts/recast-graphs.ts` prints these
 * graphs for engines.py's arguments, so they can be diffed against its JSON.
 *
 * What differs by design: engines.py copies pictures into ComfyUI's input
 * folder itself ("swap/<tag>_ref.png"); here the caller uploads them and
 * passes the names it got back. Output prefixes are the caller's too.
 *
 * Only type imports here: the CLI script runs this file with plain Node
 * (--experimental-strip-types).
 */

export type Point = { x: number; y: number }

/** The sampler settings engines.py takes on its command line (same defaults). */
export type VaceSettings = {
  prompt: string
  negative?: string
  seed?: number
  steps?: number
  cfg?: number
  shift?: number
  sampler?: string
  scheduler?: string
  lora?: string
  /** 0 = no LoRA node. */
  loraStrength?: number
  /** WanVaceToVideo control strength. */
  strength?: number
}

export const VACE_FILES = {
  unet: "Wan2.1_14B_VACE-Q4_K_M.gguf",
  clip: "umt5-xxl-encoder-Q5_K_M.gguf",
  vae: "wan_2.1_vae.safetensors",
  lora: "lightx2v_I2V_14B_480p_cfg_step_distill_rank64_bf16.safetensors",
}

export const SAM2_MODEL = "sam2.1_hiera_base_plus.safetensors"

export const SEEDVR2_FILES = {
  unet: "seedvr2_3b_int8_convrot.safetensors",
  vae: "seedvr2_ema_vae_fp16.safetensors",
}

export const DEFAULT_NEGATIVE = "blurry, low quality, distorted face, extra limbs, flicker, text, watermark"

/** Everything the graphs load, relative to the ComfyUI folder (checked on disk, like Wan2.2-Animate's). */
export const RECAST_REQUIRED = [
  `models/unet/${VACE_FILES.unet}`,
  `models/text_encoders/${VACE_FILES.clip}`,
  `models/vae/${VACE_FILES.vae}`,
  `models/loras/${VACE_FILES.lora}`,
  `models/sam2/${SAM2_MODEL}`,
  "custom_nodes/ComfyUI-GGUF",
  "custom_nodes/ComfyUI-KJNodes",
  "custom_nodes/ComfyUI-segment-anything-2",
  "custom_nodes/ComfyUI-VideoHelperSuite",
]

/** SeedVR2 (720p / 1080p), ComfyUI's native nodes. */
export const UPSCALE_REQUIRED = [`models/diffusion_models/${SEEDVR2_FILES.unet}`, `models/vae/${SEEDVR2_FILES.vae}`]

/** engines.py's `n()`: adds a node, returns its id ("1", "2", ...). */
function builder() {
  const graph: Graph = {}
  let i = 0
  const n = (class_type: string, inputs: Record<string, unknown>) => {
    i += 1
    graph[String(i)] = { class_type, inputs }
    return String(i)
  }
  return { graph, n }
}

type N = ReturnType<typeof builder>["n"]

/** The points as SAM2 takes them (engines.py passes the JSON string from its command line). */
export function pointsJson(points: Point[]) {
  return JSON.stringify(points.map((point) => ({ x: Math.round(point.x), y: Math.round(point.y) })))
}

function loadVideo(n: N, video: string, cap = 0) {
  return n("VHS_LoadVideoPath", {
    video,
    force_rate: 0,
    custom_width: 0,
    custom_height: 0,
    frame_load_cap: cap,
    skip_first_frames: 0,
    select_every_nth: 1,
  })
}

function save(n: N, images: string, prefix: string, suffix: string, fps = 16.0) {
  const video = n("CreateVideo", { images: [images, 0], fps })
  n("SaveVideo", { video: [video, 0], filename_prefix: `${prefix}${suffix}`, format: "auto", codec: "auto" })
}

function grow(n: N, mask: string, expand: number, { flip = false, blur = 0, fill = false } = {}) {
  return n("GrowMaskWithBlur", {
    mask: [mask, 0],
    expand,
    incremental_expandrate: 0,
    tapered_corners: true,
    flip_input: flip,
    blur_radius: blur,
    lerp_alpha: 1,
    decay_factor: 1,
    fill_holes: fill,
  })
}

type Size = { width: number; height: number; frames: number }

function wanVace(n: N, size: Size, s: VaceSettings, control: string, mask: string, refImage?: string) {
  const loraStrength = s.loraStrength ?? 1.0
  const unet = n("UnetLoaderGGUF", { unet_name: VACE_FILES.unet })
  let model = unet
  if (loraStrength > 0) {
    model = n("LoraLoaderModelOnly", { model: [unet, 0], lora_name: s.lora ?? VACE_FILES.lora, strength_model: loraStrength })
  }
  model = n("ModelSamplingSD3", { model: [model, 0], shift: s.shift ?? 8.0 })
  const clip = n("CLIPLoaderGGUF", { clip_name: VACE_FILES.clip, type: "wan" })
  const vae = n("VAELoader", { vae_name: VACE_FILES.vae })
  const pos = n("CLIPTextEncode", { clip: [clip, 0], text: s.prompt })
  const neg = n("CLIPTextEncode", { clip: [clip, 0], text: s.negative ?? DEFAULT_NEGATIVE })
  const vace = n("WanVaceToVideo", {
    positive: [pos, 0],
    negative: [neg, 0],
    vae: [vae, 0],
    width: size.width,
    height: size.height,
    length: size.frames,
    batch_size: 1,
    strength: s.strength ?? 1.0,
    control_video: [control, 0],
    control_masks: [mask, 0],
    ...(refImage && { reference_image: [refImage, 0] }),
  })
  const ks = n("KSampler", {
    model: [model, 0],
    seed: s.seed ?? 42,
    steps: s.steps ?? 4,
    cfg: s.cfg ?? 1.0,
    sampler_name: s.sampler ?? "lcm",
    scheduler: s.scheduler ?? "simple",
    positive: [vace, 0],
    negative: [vace, 1],
    latent_image: [vace, 2],
    denoise: 1.0,
  })
  const trim = n("TrimVideoLatent", { samples: [ks, 0], trim_amount: [vace, 3] })
  return n("VAEDecodeTiled", {
    samples: [trim, 0],
    vae: [vae, 0],
    tile_size: 512,
    overlap: 64,
    temporal_size: 64,
    temporal_overlap: 8,
  })
}

/** The reference picture padded (not cropped) onto a white canvas of the clip's size: WanVaceToVideo centre-crops otherwise. */
function refCanvas(n: N, size: Size, image: string) {
  const img = n("LoadImage", { image })
  return n("ImageResizeKJv2", {
    image: [img, 0],
    width: size.width,
    height: size.height,
    upscale_method: "lanczos",
    keep_proportion: "pad",
    pad_color: "255, 255, 255",
    crop_position: "center",
    divisible_by: 16,
    device: "cpu",
  })
}

function frames(n: N, images: string, start: number, count: number) {
  return n("ImageFromBatch", { image: [images, 0], batch_index: start, length: count })
}

function batch(n: N, first: string, second: string) {
  return n("ImageBatch", { image1: [first, 0], image2: [second, 0] })
}

function solid(n: N, size: Size, count: number, white: boolean) {
  return n("EmptyImage", { width: size.width, height: size.height, batch_size: count, color: white ? 0xffffff : 0 })
}

/** What a window keeps at its start (mask 0): the previous window's last frames, or the keyframe twice. */
export type Keep = {
  /** Previous window's output (absolute path): its last `overlap` frames are kept. */
  prev?: string
  prevFrames?: number
  overlap?: number
  /** ComfyUI input name of the restyled first frame (window 1 of a restyle). */
  first?: string
}

/**
 * engines.py keep_frames(): the previous window's last `overlap` output frames,
 * or the restyled first frame twice (WanVaceToVideo resamples the mask to latent
 * frames with nearest-exact, which reads latent frame 0's mask from pixel frame 1).
 */
function keepFrames(n: N, size: Size, keep: Keep): [string | undefined, number] {
  const overlap = keep.overlap ?? 5
  if (keep.prev) {
    const prev = n("VHS_LoadVideoPath", {
      video: keep.prev,
      force_rate: 0,
      custom_width: 0,
      custom_height: 0,
      frame_load_cap: 0,
      skip_first_frames: 0,
      select_every_nth: 1,
    })
    const kept = n("ImageFromBatch", {
      image: [prev, 0],
      batch_index: Math.max(0, (keep.prevFrames ?? 81) - overlap),
      length: overlap,
    })
    return [kept, overlap]
  }
  if (keep.first) {
    const img = n("LoadImage", { image: keep.first })
    const fit = n("ImageResizeKJv2", {
      image: [img, 0],
      width: size.width,
      height: size.height,
      upscale_method: "lanczos",
      keep_proportion: "crop",
      pad_color: "0, 0, 0",
      crop_position: "center",
      divisible_by: 16,
      device: "cpu",
    })
    return [n("RepeatImageBatch", { image: [fit, 0], amount: 2 }), 2]
  }
  return [undefined, 0]
}

// ------------------------------------------------------------------ mask

export type MaskRequest = {
  /** Absolute path of the working clip (all frames are tracked). */
  video: string
  points: Point[]
  negative?: Point[]
  /** Output prefix; engines.py: "swap/<tag>". Files: <prefix>_mask, <prefix>_overlay. */
  prefix: string
}

/** engines.py mask: SAM2 tracks the clicked target through the clip; mask video + pink overlay. */
export function buildMaskGraph(request: MaskRequest): Graph {
  const { graph, n } = builder()
  const vid = loadVideo(n, request.video)
  const sam = n("DownloadAndLoadSAM2Model", { model: SAM2_MODEL, segmentor: "video", device: "cuda", precision: "fp16" })
  const seg = n("Sam2Segmentation", {
    sam2_model: [sam, 0],
    image: [vid, 0],
    keep_model_loaded: false,
    coordinates_positive: pointsJson(request.points),
    individual_objects: false,
    ...(request.negative?.length ? { coordinates_negative: pointsJson(request.negative) } : {}),
  })
  const over = n("DrawMaskOnImage", { image: [vid, 0], mask: [seg, 0], color: "255, 0, 180", device: "cpu" })
  save(n, n("MaskToImage", { mask: [seg, 0] }), request.prefix, "_mask")
  save(n, over, request.prefix, "_overlay")
  return graph
}

// ------------------------------------------------------------------ swap

export type SwapRequest = VaceSettings &
  Keep & {
    /** Absolute path of the window's source clip (already W x H, 16 fps, `frames` frames). */
    video: string
    /** Absolute path of the target's mask video (white = target) and where this window starts in it. */
    maskVideo: string
    maskSkip?: number
    width: number
    height: number
    /** Wan length (4k+1): engines.py's L. */
    frames: number
    /** ComfyUI input name of the reference picture (or sheet). */
    ref?: string
    /** Location swap: keep the picked subject, repaint everything else. */
    invert?: boolean
    expand?: number
    /** Output prefix; files: <prefix> (pasted back), <prefix>_raw, <prefix>_control. */
    prefix: string
  }

/**
 * engines.py swap: VACE repaints only the target's mask (grown and filled), from
 * the reference picture on a white canvas, then the result is pasted back
 * through the mask grown 4 + blurred 6, so everything else stays the source's
 * own pixels.
 */
export function buildSwapGraph(request: SwapRequest): Graph {
  const { graph, n } = builder()
  const size = { width: request.width, height: request.height, frames: request.frames }
  const L = request.frames
  const vid = loadVideo(n, request.video, L)
  const mv = n("VHS_LoadVideoPath", {
    video: request.maskVideo,
    force_rate: 0,
    custom_width: 0,
    custom_height: 0,
    frame_load_cap: L,
    skip_first_frames: request.maskSkip ?? 0,
    select_every_nth: 1,
  })
  const seg = n("ThresholdMask", { mask: [n("ImageToMask", { image: [mv, 0], channel: "red" }), 0], value: 0.5 })
  // Location: keep the picked subject (shrunk a little so its old outline is repainted), regenerate the rest.
  const regen = request.invert ? grow(n, seg, -4, { flip: true }) : grow(n, seg, request.expand ?? 12, { fill: true })
  const masked = n("DrawMaskOnImage", { image: [vid, 0], mask: [regen, 0], color: "127, 127, 127", device: "cpu" })
  const [keep, k] = keepFrames(n, size, request)
  let control: string
  let cmask: string
  if (keep) {
    control = batch(n, keep, frames(n, masked, k, L - k))
    const black = solid(n, size, k, false)
    const rest = frames(n, n("MaskToImage", { mask: [regen, 0] }), k, L - k)
    cmask = n("ImageToMask", { image: [batch(n, black, rest), 0], channel: "red" })
  } else {
    control = masked
    cmask = regen
  }
  const ref = request.ref ? refCanvas(n, size, request.ref) : undefined
  const dec = wanVace(n, size, request, control, cmask, ref)
  const feather = grow(n, cmask, 4, { blur: 6 })
  const comp = n("ImageCompositeMasked", {
    destination: [vid, 0],
    source: [dec, 0],
    x: 0,
    y: 0,
    resize_source: false,
    mask: [feather, 0],
  })
  save(n, comp, request.prefix, "")
  save(n, dec, request.prefix, "_raw")
  save(n, control, request.prefix, "_control")
  return graph
}

// --------------------------------------------------------------- restyle

export type RestyleRequest = VaceSettings &
  Keep & {
    video: string
    width: number
    height: number
    frames: number
    /** canny = strict (0.2/0.5); soft = loose (0.4/0.8 + blur). */
    control?: "canny" | "soft"
    ref?: string
    /** Output prefix; files: <prefix>, <prefix>_control. */
    prefix: string
  }

/**
 * engines.py restyle: VACE follows the clip's motion and camera through an edge
 * map; the look comes from the kept first frames (the keyframe in window 1, the
 * previous window's last frames after that), or, for window 1 of a text-only
 * restyle, from the prompt alone.
 */
export function buildRestyleGraph(request: RestyleRequest): Graph {
  const { graph, n } = builder()
  const size = { width: request.width, height: request.height, frames: request.frames }
  const L = request.frames
  const vid = loadVideo(n, request.video, L)
  // Without a keyframe or a previous window (window 1 of a text-only restyle) every frame is generated from the
  // prompt and the edges.
  const [keep, k] = keepFrames(n, size, request)
  const soft = request.control === "soft"
  const [lo, hi] = soft ? [0.4, 0.8] : [0.2, 0.5]
  let edges = n("Canny", { image: [keep ? frames(n, vid, k, L - k) : vid, 0], low_threshold: lo, high_threshold: hi })
  if (soft) edges = n("ImageBlur", { image: [edges, 0], blur_radius: 2, sigma: 1.0 })
  let control: string
  let cmask: string
  if (keep) {
    control = batch(n, keep, edges)
    const black = solid(n, size, k, false)
    const white = solid(n, size, L - k, true)
    cmask = n("ImageToMask", { image: [batch(n, black, white), 0], channel: "red" })
  } else {
    control = edges
    cmask = n("ImageToMask", { image: [solid(n, size, L, true), 0], channel: "red" })
  }
  const ref = request.ref ? refCanvas(n, size, request.ref) : undefined
  const dec = wanVace(n, size, request, control, cmask, ref)
  save(n, dec, request.prefix, "")
  save(n, control, request.prefix, "_control")
  return graph
}

// --------------------------------------------------------------- upscale

export type UpscaleRequest = {
  video: string
  /** The clip's height (engines.py probes it) and the height wanted. */
  sourceHeight: number
  height: number
  seed?: number
  /** VAEDecodeTiled tile size (engines.py --decode-tile, default 256). */
  decodeTile?: number
  prefix: string
}

/** Python's round(x, 4) for the values used here. */
function round4(value: number) {
  return Math.round(value * 10_000) / 10_000
}

/** engines.py upscale: SeedVR2 3B with ComfyUI's native nodes, one step, lab colour correction. */
export function buildUpscaleGraph(request: UpscaleRequest): Graph {
  const { graph, n } = builder()
  const vid = loadVideo(n, request.video)
  const scale = round4(request.height / request.sourceHeight)
  const rs = n("ResizeImageMaskNode", {
    input: [vid, 0],
    resize_type: "scale by multiplier",
    "resize_type.multiplier": scale,
    scale_method: "lanczos",
  })
  const pre = n("SeedVR2Preprocess", { resized_images: [rs, 0] })
  const unet = n("UNETLoader", { unet_name: SEEDVR2_FILES.unet, weight_dtype: "default" })
  const vae = n("VAELoader", { vae_name: SEEDVR2_FILES.vae })
  const enc = n("VAEEncode", { pixels: [pre, 0], vae: [vae, 0] })
  const chunk = n("SeedVR2TemporalChunk", { latent: [enc, 0], temporal_overlap: 2, chunking_mode: "auto" })
  const cond = n("SeedVR2Conditioning", { model: [unet, 0], vae_conditioning: [chunk, 0] })
  const ks = n("KSampler", {
    model: [unet, 0],
    seed: request.seed ?? 42,
    steps: 1,
    cfg: 1.0,
    sampler_name: "euler",
    scheduler: "simple",
    positive: [cond, 0],
    negative: [cond, 1],
    latent_image: [chunk, 0],
    denoise: 1.0,
  })
  const merge = n("SeedVR2TemporalMerge", { latents: [ks, 0], temporal_overlap: [chunk, 1] })
  // Plain VAEDecode picks 512 px tiles at 1080p and runs out of the 3060's 12 GB; the SeedVR2 VAE slices time itself.
  const dec = n("VAEDecodeTiled", {
    samples: [merge, 0],
    vae: [vae, 0],
    tile_size: request.decodeTile ?? 256,
    overlap: 32,
    temporal_size: 64,
    temporal_overlap: 8,
  })
  const post = n("SeedVR2PostProcessing", {
    images: [dec, 0],
    original_resized_images: [rs, 0],
    color_correction_method: "lab",
  })
  save(n, post, request.prefix, "")
  return graph
}

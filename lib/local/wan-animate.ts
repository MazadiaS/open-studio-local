import { access } from "node:fs/promises"
import path from "node:path"

import type { Graph } from "@/lib/local/comfy"
import { QWEN_DIR } from "@/lib/local/qwen"
import { WAN_FPS, wanLength } from "@/lib/remake/sizes"

export { WAN_FPS, wanLength }

/**
 * Wan2.2-Animate character replacement ("motion transfer") for Scene Remake:
 * port of the graph in ~/reel-match-wan/wan_animate.py (after Kijai's
 * WanAnimate_native_example_01, GGUF loaders). It runs on the second ComfyUI
 * (~/turtle-drive-v2/comfy, :8190, the same server as the Qwen keyframe
 * editor; started and stopped by lib/local/qwen.ts).
 *
 * The person the detector ranks first in each frame (YOLO top box) is tracked:
 * ViTPose body + face drive the new character, SAM2 masks them out, the rest of
 * the frame comes from the source clip. Input: the shot at 16 fps, already at
 * the output size; output: 16 fps, no sound. One pass replaces one person.
 */

export const WAN_FILES = {
  unet: "Wan2.2-Animate-14B-Q4_K_M.gguf",
  textEncoder: "umt5-xxl-encoder-Q5_K_M.gguf",
  clipVision: "clip_vision_h.safetensors",
  vae: "wan_2.1_vae.safetensors",
  lightx2v: "lightx2v_I2V_14B_480p_cfg_step_distill_rank64_bf16.safetensors",
  relight: "WanAnimate_relight_lora_fp16_resized_from_128_to_dynamic_22.safetensors",
  vitpose: "vitpose-l-wholebody.onnx",
  yolo: "yolov10m.onnx",
  sam2: "sam2.1_hiera_base_plus.safetensors",
}

/** Everything the graph loads, relative to the ComfyUI folder. */
const REQUIRED = [
  `models/unet/${WAN_FILES.unet}`,
  `models/text_encoders/${WAN_FILES.textEncoder}`,
  `models/clip_vision/${WAN_FILES.clipVision}`,
  `models/vae/${WAN_FILES.vae}`,
  `models/loras/${WAN_FILES.lightx2v}`,
  `models/loras/${WAN_FILES.relight}`,
  `models/detection/${WAN_FILES.vitpose}`,
  `models/detection/${WAN_FILES.yolo}`,
  `models/sam2/${WAN_FILES.sam2}`,
  "custom_nodes/ComfyUI-GGUF",
  "custom_nodes/ComfyUI-WanAnimatePreprocess",
  "custom_nodes/ComfyUI-KJNodes",
  "custom_nodes/ComfyUI-segment-anything-2",
  "custom_nodes/ComfyUI-VideoHelperSuite",
]

/**
 * The model files and custom nodes that are not there (empty = installed).
 * Checked on disk, because the :8190 server is usually not running.
 */
export async function wanAnimateMissing(dir = QWEN_DIR) {
  const missing: string[] = []
  for (const file of REQUIRED) {
    await access(path.join(dir, file)).catch(() => missing.push(file))
  }
  return missing
}

export type WanAnimateRequest = {
  /** Absolute path of the input clip (16 fps, already width x height), read by VHS_LoadVideoPath. */
  video: string
  /** Frames in that clip. */
  frames: number
  /** ComfyUI input name of the character's reference picture (from `uploadImage`). */
  ref: string
  prompt: string
  seed: number
  width: number
  height: number
  /** Output name; saved as openstudio/<name>_00001_.mp4. */
  name: string
  steps?: number
  lightx2v?: number
  relight?: number
}

/**
 * The replacement graph of wan_animate.py (same nodes, wiring and settings),
 * without its debug pose/background videos.
 */
export function buildWanAnimateGraph(request: WanAnimateRequest): Graph {
  const { width: W, height: H } = request
  const P: Graph = {}
  let i = 0
  const n = (class_type: string, inputs: Record<string, unknown>) => {
    i += 1
    P[String(i)] = { class_type, inputs }
    return String(i)
  }

  const unet = n("UnetLoaderGGUF", { unet_name: WAN_FILES.unet })
  let model = n("LoraLoaderModelOnly", {
    model: [unet, 0],
    strength_model: request.lightx2v ?? 1.2,
    lora_name: WAN_FILES.lightx2v,
  })
  model = n("LoraLoaderModelOnly", {
    model: [model, 0],
    strength_model: request.relight ?? 1.0,
    lora_name: WAN_FILES.relight,
  })
  const clip = n("CLIPLoaderGGUF", { clip_name: WAN_FILES.textEncoder, type: "wan" })
  const vae = n("VAELoader", { vae_name: WAN_FILES.vae })
  const clipVision = n("CLIPVisionLoader", { clip_name: WAN_FILES.clipVision })
  const ref = n("LoadImage", { image: request.ref })
  const refSized = n("ImageResizeKJv2", {
    image: [ref, 0],
    width: W,
    height: H,
    upscale_method: "lanczos",
    keep_proportion: "pad_edge_pixel",
    pad_color: "0, 0, 0",
    crop_position: "center",
    divisible_by: 16,
    device: "cpu",
  })
  const refEncoded = n("CLIPVisionEncode", { clip_vision: [clipVision, 0], image: [refSized, 0], crop: "none" })
  const video = n("VHS_LoadVideoPath", {
    video: request.video,
    force_rate: 0,
    custom_width: 0,
    custom_height: 0,
    frame_load_cap: 0,
    skip_first_frames: 0,
    select_every_nth: 1,
  })
  const detector = n("OnnxDetectionModelLoader", {
    vitpose_model: WAN_FILES.vitpose,
    yolo_model: WAN_FILES.yolo,
    onnx_device: "CUDAExecutionProvider",
  })
  const poseFace = n("PoseAndFaceDetection", {
    model: [detector, 0],
    images: [video, 0],
    width: W,
    height: H,
    face_padding: 0,
  })
  const pose = n("DrawViTPose", {
    pose_data: [poseFace, 0],
    width: W,
    height: H,
    retarget_padding: 16,
    body_stick_width: -1,
    hand_stick_width: -1,
    draw_head: "True",
  })
  const sam = n("DownloadAndLoadSAM2Model", {
    model: WAN_FILES.sam2,
    segmentor: "video",
    device: "cuda",
    precision: "fp16",
  })
  const segment = n("Sam2Segmentation", {
    sam2_model: [sam, 0],
    image: [video, 0],
    keep_model_loaded: false,
    coordinates_positive: [poseFace, 2],
    individual_objects: false,
  })
  const grown = n("GrowMaskWithBlur", {
    mask: [segment, 0],
    expand: 10,
    incremental_expandrate: 0,
    tapered_corners: true,
    flip_input: false,
    blur_radius: 0,
    lerp_alpha: 1,
    decay_factor: 1,
    fill_holes: false,
  })
  const blocks = n("BlockifyMask", { masks: [grown, 0], block_size: 32, device: "cpu" })
  const background = n("DrawMaskOnImage", { image: [video, 0], mask: [blocks, 0], color: "0, 0, 0", device: "cpu" })
  const positive = n("CLIPTextEncode", { clip: [clip, 0], text: request.prompt })
  const negative = n("ConditioningZeroOut", { conditioning: [positive, 0] })
  const animate = n("WanAnimateToVideo", {
    positive: [positive, 0],
    negative: [negative, 0],
    vae: [vae, 0],
    width: W,
    height: H,
    length: wanLength(request.frames),
    batch_size: 1,
    clip_vision_output: [refEncoded, 0],
    reference_image: [refSized, 0],
    face_video: [poseFace, 1],
    pose_video: [pose, 0],
    continue_motion_max_frames: 5,
    background_video: [background, 0],
    character_mask: [blocks, 0],
    video_frame_offset: 0,
  })
  const guider = n("CFGGuider", { model: [model, 0], positive: [animate, 0], negative: [animate, 1], cfg: 1.0 })
  const sampler = n("KSamplerSelect", { sampler_name: "lcm" })
  const sigmas = n("BasicScheduler", { model: [model, 0], scheduler: "simple", steps: request.steps ?? 4, denoise: 1.0 })
  const noise = n("RandomNoise", { noise_seed: request.seed })
  const sampled = n("SamplerCustomAdvanced", {
    noise: [noise, 0],
    guider: [guider, 0],
    sampler: [sampler, 0],
    sigmas: [sigmas, 0],
    latent_image: [animate, 2],
  })
  const trimmed = n("TrimVideoLatent", { samples: [sampled, 0], trim_amount: [animate, 3] })
  const decoded = n("VAEDecodeTiled", {
    samples: [trimmed, 0],
    vae: [vae, 0],
    tile_size: 512,
    overlap: 64,
    temporal_size: 64,
    temporal_overlap: 8,
  })
  const created = n("CreateVideo", { images: [decoded, 0], fps: WAN_FPS })
  n("SaveVideo", { video: [created, 0], filename_prefix: `openstudio/${request.name}`, format: "auto", codec: "auto" })
  return P
}

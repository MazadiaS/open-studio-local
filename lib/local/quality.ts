import { loaderOptions } from "@/lib/local/comfy"

/**
 * Optional quality steps after H3. None of their models is installed today,
 * so every clip is H3's own 864x480 or 1344x768 at 24 fps. The ranked list of
 * models to add, with sizes and licences, is in MODELS.md.
 *
 * - Frame interpolation (core FrameInterpolate node, FILM or RIFE weights in
 *   `models/frame_interpolation/`): 24 → 48 fps, smoother motion. Wired in,
 *   but untested (no model here), so it is opt-in: OPENSTUDIO_INTERPOLATE=1.
 * - 1080p two-pass (H3 latent upscaler 3D, core LatentUpscaleModelLoader +
 *   MiniMaxH3LatentUpscaleWithModel): wired in comfy.ts, offered only when
 *   the upscaler file is in `models/latent_upscale_models/`. Not run on this
 *   GPU yet.
 * - Pixel upscalers (SeedVR2, RelayVSR, Real-ESRGAN): not wired; see MODELS.md.
 */

/** The upscaler file the 1080p mode is built for. */
export const LATENT_UPSCALER = "minimax_h3_latent_upscaler_3d_conv_v1_bf16.safetensors"
/**
 * Other names of the same 3D model (fp16, renamed copies). The 2D release
 * ("2d_conv") needs its author's custom node, so it does not count.
 */
const LATENT_UPSCALER_LIKE = /minimax_h3_latent_upscaler_3d/i

const PREFERRED_INTERPOLATION = ["film_net_fp16.safetensors"]

/** Interpolation, when OPENSTUDIO_INTERPOLATE=1 and a model is installed. */
export async function interpolationStep() {
  if (process.env.OPENSTUDIO_INTERPOLATE !== "1") return undefined
  const installed = await loaderOptions("FrameInterpolationModelLoader", "model_name")
  const model =
    PREFERRED_INTERPOLATION.find((name) => installed.includes(name)) ?? installed[0]
  return model ? { model, multiplier: 2 } : undefined
}

/** The installed H3 latent upscaler for the 1080p mode, if there is one. */
export async function latentUpscaler() {
  const installed = await loaderOptions("LatentUpscaleModelLoader", "model_name")
  return installed.includes(LATENT_UPSCALER)
    ? LATENT_UPSCALER
    : installed.find((name) => LATENT_UPSCALER_LIKE.test(name))
}

/** What the quality steps can use right now, for the status pill. */
export async function qualityStatus() {
  const [interpolation, latentUpscale, upscale] = await Promise.all([
    loaderOptions("FrameInterpolationModelLoader", "model_name"),
    loaderOptions("LatentUpscaleModelLoader", "model_name"),
    loaderOptions("UpscaleModelLoader", "model_name"),
  ])
  return { interpolation, latentUpscale, upscale }
}

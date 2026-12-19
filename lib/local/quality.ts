import { loaderOptions } from "@/lib/local/comfy"

/**
 * Optional quality steps after H3. None of their models is installed today,
 * so every clip is H3's own 864x480 or 1344x768 at 24 fps. The ranked list of
 * models to add, with sizes and licences, is in MODELS.md.
 *
 * - Frame interpolation (core FrameInterpolate node, FILM or RIFE weights in
 *   `models/frame_interpolation/`): 24 → 48 fps, smoother motion. Wired in,
 *   but untested (no model here), so it is opt-in: OPENSTUDIO_INTERPOLATE=1.
 * - Upscaling (H3 latent upscaler, SeedVR2, RelayVSR): not wired yet. Their
 *   graphs must be tried on this GPU first; see MODELS.md.
 */

const PREFERRED_INTERPOLATION = ["film_net_fp16.safetensors"]

/** Interpolation, when OPENSTUDIO_INTERPOLATE=1 and a model is installed. */
export async function interpolationStep() {
  if (process.env.OPENSTUDIO_INTERPOLATE !== "1") return undefined
  const installed = await loaderOptions("FrameInterpolationModelLoader", "model_name")
  const model =
    PREFERRED_INTERPOLATION.find((name) => installed.includes(name)) ?? installed[0]
  return model ? { model, multiplier: 2 } : undefined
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

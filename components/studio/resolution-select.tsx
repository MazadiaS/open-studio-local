"use client"

import { OptionSelect } from "@/components/studio/option-select"
import { isTwoPass, RESOLUTION_LABELS, type Resolution } from "@/lib/catalog"
import { useGpuStatus } from "@/lib/local-gpu"

type ResolutionSelectProps = {
  value: Resolution
  onValueChange: (value: Resolution) => void
  resolutions: readonly Resolution[]
  className?: string
}

/**
 * The size picker. 1080p (two-pass) needs H3's latent upscaler in ComfyUI;
 * without it the option stays visible but cannot be picked.
 */
export function ResolutionSelect({
  value,
  onValueChange,
  resolutions,
  className,
}: ResolutionSelectProps) {
  const gpu = useGpuStatus(30_000)

  return (
    <OptionSelect
      label="Resolution"
      value={value}
      onValueChange={onValueChange}
      className={className}
      options={resolutions.map((resolution) => {
        const missing = isTwoPass(resolution) && gpu?.upscaler === false
        return {
          value: resolution,
          label: missing
            ? `${RESOLUTION_LABELS[resolution]} · upscaler not installed`
            : RESOLUTION_LABELS[resolution],
          disabled: missing,
        }
      })}
    />
  )
}

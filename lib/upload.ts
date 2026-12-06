"use client"

/** A file the member attached: where it was stored, and a local preview. */
export type Upload = {
  key: string
  previewUrl: string
  name: string
  /** Length in seconds, for clips. */
  duration?: number
}

function readDuration(url: string) {
  return new Promise<number>((resolve, reject) => {
    const video = document.createElement("video")
    video.preload = "metadata"
    video.onloadedmetadata = () => resolve(video.duration)
    video.onerror = () => reject(new Error("That clip could not be read."))
    video.src = url
  })
}

/**
 * Stores a reference image or clip for the active organization. Rejects with
 * a readable message when the file is refused.
 */
export async function uploadFile(
  file: File,
  check?: (duration: number | undefined) => string | null
): Promise<Upload> {
  const previewUrl = URL.createObjectURL(file)

  try {
    const duration = file.type.startsWith("video/")
      ? await readDuration(previewUrl)
      : undefined
    const problem = check?.(duration)
    if (problem) throw new Error(problem)

    const body = new FormData()
    body.append("file", file)
    const response = await fetch("/api/uploads", { method: "POST", body })
    const result: { key?: string; error?: string } = await response
      .json()
      .catch(() => ({}))

    if (!response.ok || !result.key) {
      throw new Error(result.error ?? "The upload failed. Try again.")
    }
    return { key: result.key, previewUrl, name: file.name, duration }
  } catch (error) {
    URL.revokeObjectURL(previewUrl)
    throw error
  }
}

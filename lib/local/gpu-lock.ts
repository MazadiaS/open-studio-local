/**
 * One GPU, two workers in this process: the generation worker (H3 clips) and
 * Scene Remake (Qwen keyframes, then H3 renders). Qwen-Image-Edit (~15 GB
 * RAM) and H3 (~30 GB) must never be loaded at the same time on this 32 GB
 * PC, so each worker holds this lock while it uses the GPU servers. Holders
 * run one after the other, in the order they asked.
 */

type Holder = { who: string; since: number }

const globalForLock = globalThis as { __gpuLock?: { tail: Promise<void>; holder?: Holder } }
const lock = (globalForLock.__gpuLock ??= { tail: Promise.resolve() })

/** Who holds the GPU now, if anyone ("generation", "remake: keyframes" ...). */
export function gpuHolder() {
  return lock.holder
}

export async function withGpu<T>(who: string, run: () => Promise<T>): Promise<T> {
  const previous = lock.tail
  let release!: () => void
  lock.tail = new Promise<void>((resolve) => (release = resolve))
  await previous
  lock.holder = { who, since: Date.now() }
  try {
    return await run()
  } finally {
    lock.holder = undefined
    release()
  }
}

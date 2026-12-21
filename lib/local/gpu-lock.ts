/**
 * One GPU, three workers in this process: the generation worker (H3 clips),
 * Scene Remake (Qwen keyframes, then H3 renders) and Recast (VACE, SAM2,
 * Qwen and SeedVR2 on the :8190 server). Qwen-Image-Edit (~15 GB RAM) and H3
 * (~30 GB) must never be loaded at the same time on this 32 GB PC, so each
 * worker holds this lock while it uses the GPU servers. Holders run one after
 * the other, in the order they asked.
 */

type Holder = { who: string; since: number }

const globalForLock = globalThis as {
  __gpuLock?: { tail: Promise<void>; holder?: Holder; waiting?: { who: string }[] }
}
const lock = (globalForLock.__gpuLock ??= { tail: Promise.resolve() })
const waiting = (lock.waiting ??= [])

/** Who holds the GPU now, if anyone ("generation", "remake: keyframes" ...). */
export function gpuHolder() {
  return lock.holder
}

/** Who is waiting for the GPU, in order (Recast asks before it keeps the :8190 server loaded). */
export function gpuWaiting() {
  return waiting.map((entry) => entry.who)
}

export async function withGpu<T>(who: string, run: () => Promise<T>): Promise<T> {
  const previous = lock.tail
  let release!: () => void
  lock.tail = new Promise<void>((resolve) => (release = resolve))
  const ticket = { who }
  waiting.push(ticket)
  try {
    await previous
  } finally {
    waiting.splice(waiting.indexOf(ticket), 1)
  }
  lock.holder = { who, since: Date.now() }
  try {
    return await run()
  } finally {
    lock.holder = undefined
    release()
  }
}

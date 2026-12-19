import { open, type FileHandle } from "node:fs/promises"

const CHUNK = 256 * 1024

/**
 * Bytes start..end (inclusive) of a file as a web stream for a Response.
 * Pull-based, so a client that goes away (a <video> seeking, a closed tab)
 * just cancels it. `Readable.toWeb(createReadStream())` kept pushing after
 * the cancel and threw "Invalid state: Controller is already closed" as an
 * uncaught exception in the server (reproduced 2026-12-20 with aborted range
 * downloads).
 */
export function fileStream(file: string, start: number, end: number): ReadableStream<Uint8Array> {
  let handle: FileHandle | undefined
  let position = start
  let closed = false
  const close = async () => {
    if (closed) return
    closed = true
    await handle?.close().catch(() => undefined)
  }
  return new ReadableStream<Uint8Array>({
    async start() {
      handle = await open(file, "r")
    },
    async pull(controller) {
      const size = Math.min(CHUNK, end - position + 1)
      if (closed) return
      if (size <= 0) {
        await close()
        controller.close()
        return
      }
      const buffer = new Uint8Array(size)
      const { bytesRead } = await handle!.read(buffer, 0, size, position)
      if (closed) return
      if (bytesRead === 0) {
        await close()
        controller.close()
        return
      }
      position += bytesRead
      controller.enqueue(buffer.subarray(0, bytesRead))
    },
    async cancel() {
      await close()
    },
  })
}

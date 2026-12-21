#!/usr/bin/env node
/**
 * A fake ComfyUI for offline tests of Recast (and the :8190 paths of Scene
 * Remake): the HTTP API the app calls, no GPU. Each queued graph is checked
 * (known node classes, links to existing nodes, video and picture inputs that
 * exist), waits FAKE_COMFY_JOB_MS, and then "runs": every SaveVideo / SaveImage
 * gets a file of the size and frame count the graph would make (worked out
 * node by node), made with ffmpeg from the graph's first input video or
 * picture (tinted), named as ComfyUI names them (<prefix>_00001_.mp4).
 *
 *   FAKE_COMFY_DIR=/tmp/fake FAKE_COMFY_PORT=8390 node scripts/fake-comfy.mjs
 *
 * Point the app at it with OPENSTUDIO_QWEN_URL=http://127.0.0.1:8390 and
 * OPENSTUDIO_QWEN_DIR=$FAKE_COMFY_DIR (uploads land in <dir>/input, outputs in
 * <dir>/output, so the app's clean-up is exercised too). Every graph received
 * is kept in <dir>/graphs/<n>_<prompt id>.json.
 *
 * Endpoints: POST /prompt, GET /queue, POST /queue {delete}, GET /history/<id>,
 * GET /view, POST /upload/image, POST /free, POST /interrupt {prompt_id},
 * GET /object_info/<node>.
 */
import { execFile } from "node:child_process"
import { randomUUID } from "node:crypto"
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs"
import { createServer } from "node:http"
import path from "node:path"
import { promisify } from "node:util"

const run = promisify(execFile)
const DIR = path.resolve(process.env.FAKE_COMFY_DIR ?? "fake-comfy")
const PORT = Number(process.env.FAKE_COMFY_PORT ?? 8390)
const JOB_MS = Number(process.env.FAKE_COMFY_JOB_MS ?? 1500)
for (const folder of ["input", "output", "graphs"]) mkdirSync(path.join(DIR, folder), { recursive: true })

/** Node classes the app's graphs use (an unknown class is refused, as ComfyUI does). */
const KNOWN = new Set([
  "VHS_LoadVideoPath", "LoadImage", "ImageResizeKJv2", "ImageScaleToTotalPixels", "ImageScale", "ImageFromBatch",
  "ImageBatch", "EmptyImage", "RepeatImageBatch", "Canny", "ImageBlur", "DrawMaskOnImage", "MaskToImage",
  "ImageToMask", "ThresholdMask", "GrowMaskWithBlur", "BlockifyMask", "MaskComposite", "ImageCompositeMasked",
  "DownloadAndLoadSAM2Model", "Sam2Segmentation", "UnetLoaderGGUF", "UNETLoader", "LoraLoaderModelOnly",
  "ModelSamplingSD3", "ModelSamplingAuraFlow", "CLIPLoaderGGUF", "CLIPLoader", "VAELoader", "CLIPTextEncode",
  "WanVaceToVideo", "KSampler", "TrimVideoLatent", "VAEDecodeTiled", "VAEDecode", "VAEEncode", "CreateVideo",
  "SaveVideo", "SaveImage", "ResizeImageMaskNode", "SeedVR2Preprocess", "SeedVR2TemporalChunk",
  "SeedVR2Conditioning", "SeedVR2TemporalMerge", "SeedVR2PostProcessing", "TextEncodeQwenImageEditPlus",
  "FluxKontextMultiReferenceLatentMethod", "CLIPVisionLoader", "CLIPVisionEncode", "OnnxDetectionModelLoader",
  "PoseAndFaceDetection", "DrawViTPose", "ConditioningZeroOut", "WanAnimateToVideo", "CFGGuider",
  "KSamplerSelect", "BasicScheduler", "RandomNoise", "SamplerCustomAdvanced",
])
const OUTPUT_NODES = new Set(["SaveVideo", "SaveImage"])

let counter = 0
/** { id, number, graph, client } */
const pending = []
let running
/** prompt id -> history entry */
const history = new Map()

const log = (...parts) => console.log(new Date().toISOString().slice(11, 19), ...parts)
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const isLink = (value) => Array.isArray(value) && value.length === 2 && typeof value[0] === "string" && typeof value[1] === "number"

// ------------------------------------------------------------- media

const probes = new Map()
async function probe(file) {
  if (probes.has(file)) return probes.get(file)
  const { stdout } = await run("ffprobe", ["-v", "error", "-count_frames", "-select_streams", "v:0", "-show_entries", "stream=width,height,nb_read_frames", "-of", "json", file])
  const stream = JSON.parse(stdout).streams[0]
  const info = { width: Number(stream.width), height: Number(stream.height), frames: Number(stream.nb_read_frames) || 1 }
  probes.set(file, info)
  return info
}

function inputFile(name) {
  return path.join(DIR, "input", name)
}

/** What a node output is: frames and picture size (latents count as frames at pixel size). */
async function shape(graph, id, cache = new Map()) {
  if (cache.has(id)) return cache.get(id)
  const node = graph[id]
  const inputs = node.inputs
  const of = (key) => (isLink(inputs[key]) ? shape(graph, inputs[key][0], cache) : undefined)
  const first = async (...keys) => {
    for (const key of keys) if (isLink(inputs[key])) return shape(graph, inputs[key][0], cache)
    return { width: 64, height: 64, frames: 1 }
  }
  let result
  switch (node.class_type) {
    case "VHS_LoadVideoPath": {
      const info = await probe(inputs.video)
      const skip = Number(inputs.skip_first_frames || 0)
      const cap = Number(inputs.frame_load_cap || 0)
      result = { width: info.width, height: info.height, frames: Math.max(0, Math.min(cap || Infinity, info.frames - skip)) }
      break
    }
    case "LoadImage":
      result = { ...(await probe(inputFile(inputs.image))), frames: 1 }
      break
    case "ImageResizeKJv2":
    case "ImageScale":
      result = { ...(await of("image")), width: inputs.width, height: inputs.height }
      break
    case "ImageScaleToTotalPixels": {
      const source = await of("image")
      const scale = Math.sqrt((Number(inputs.megapixels) * 1024 * 1024) / (source.width * source.height))
      const step = Number(inputs.resolution_steps || 1)
      const snap = (value) => Math.max(step, Math.round((value * scale) / step) * step)
      result = { frames: source.frames, width: snap(source.width), height: snap(source.height) }
      break
    }
    case "ImageFromBatch": {
      const source = await of("image")
      result = { ...source, frames: Math.max(0, Math.min(Number(inputs.length), source.frames - Number(inputs.batch_index))) }
      break
    }
    case "ImageBatch": {
      const [a, b] = [await of("image1"), await of("image2")]
      result = { ...a, frames: a.frames + b.frames }
      break
    }
    case "EmptyImage":
      result = { width: inputs.width, height: inputs.height, frames: inputs.batch_size }
      break
    case "RepeatImageBatch": {
      const source = await of("image")
      result = { ...source, frames: source.frames * Number(inputs.amount) }
      break
    }
    case "WanVaceToVideo":
    case "WanAnimateToVideo":
      result = { width: inputs.width, height: inputs.height, frames: inputs.length }
      break
    case "ResizeImageMaskNode": {
      const source = await of("input")
      const scale = Number(inputs["resize_type.multiplier"] ?? 1)
      result = { frames: source.frames, width: Math.round(source.width * scale), height: Math.round(source.height * scale) }
      break
    }
    case "DrawViTPose":
      result = { ...(await of("pose_data")), width: inputs.width, height: inputs.height }
      break
    default:
      result = await first("images", "image", "pixels", "samples", "latent_image", "latent", "latents", "destination", "mask", "masks", "input", "resized_images", "pose_data", "vae_conditioning", "conditioning", "positive")
  }
  cache.set(id, result)
  return result
}

/** The file name ComfyUI would use for this prefix (counter after the files already there). */
function outputName(prefix, extension) {
  const subfolder = path.dirname(prefix) === "." ? "" : path.dirname(prefix)
  const base = path.basename(prefix)
  const folder = path.join(DIR, "output", subfolder)
  mkdirSync(folder, { recursive: true })
  const taken = readdirSync(folder)
    .map((name) => new RegExp(`^${base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}_(\\d+)_\\.`).exec(name)?.[1])
    .filter(Boolean)
    .map(Number)
  const next = (taken.length ? Math.max(...taken) : 0) + 1
  const filename = `${base}_${String(next).padStart(5, "0")}_.${extension}`
  return { subfolder, filename, file: path.join(folder, filename) }
}

/** Makes one output file of the right size and length. */
async function render(graph, id, hue) {
  const node = graph[id]
  const ids = Object.keys(graph).sort((a, b) => Number(a) - Number(b))
  const video = ids.map((key) => graph[key]).find((entry) => entry.class_type === "VHS_LoadVideoPath")?.inputs.video
  const image = ids.map((key) => graph[key]).find((entry) => entry.class_type === "LoadImage")?.inputs.image
  if (node.class_type === "SaveVideo") {
    const created = graph[node.inputs.video[0]]
    const size = await shape(graph, created.inputs.images[0])
    const fps = Number(created.inputs.fps ?? 16)
    const out = outputName(node.inputs.filename_prefix, "mp4")
    const grey = /_mask$/.test(node.inputs.filename_prefix)
    const look = `scale=${size.width}:${size.height},setsar=1,${grey ? "format=gray," : `hue=h=${hue},`}format=yuv420p`
    const source = video ? ["-stream_loop", "-1", "-i", video] : image ? ["-loop", "1", "-i", inputFile(image)] : ["-f", "lavfi", "-i", `testsrc2=s=${size.width}x${size.height}:r=${fps}`]
    await run("ffmpeg", ["-y", "-nostdin", "-loglevel", "error", ...source, "-vf", look, "-frames:v", String(size.frames), "-r", String(fps), "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", out.file])
    return { field: "images", entry: { filename: out.filename, subfolder: out.subfolder, type: "output" }, animated: true }
  }
  const size = await shape(graph, node.inputs.images[0])
  const out = outputName(node.inputs.filename_prefix, "png")
  const source = image ? ["-i", inputFile(image)] : video ? ["-i", video] : ["-f", "lavfi", "-i", `testsrc2=s=${size.width}x${size.height}`]
  await run("ffmpeg", ["-y", "-nostdin", "-loglevel", "error", ...source, "-vf", `scale=${size.width}:${size.height},hue=h=${hue}`, "-frames:v", "1", "-update", "1", out.file])
  return { field: "images", entry: { filename: out.filename, subfolder: out.subfolder, type: "output" } }
}

// ------------------------------------------------------------- queue

function validate(graph) {
  const errors = {}
  if (!graph || typeof graph !== "object" || !Object.keys(graph).length) return { message: "empty prompt", errors }
  for (const [id, node] of Object.entries(graph)) {
    const problems = []
    if (!KNOWN.has(node?.class_type)) problems.push(`unknown node class ${node?.class_type}`)
    for (const [key, value] of Object.entries(node?.inputs ?? {})) {
      if (isLink(value) && !graph[value[0]]) problems.push(`${key} links to missing node ${value[0]}`)
    }
    if (node?.class_type === "VHS_LoadVideoPath" && !existsSync(node.inputs.video)) problems.push(`video not found: ${node.inputs.video}`)
    if (node?.class_type === "LoadImage" && !existsSync(inputFile(node.inputs.image))) problems.push(`image not found: ${node.inputs.image}`)
    if (problems.length) errors[id] = { errors: problems.map((message) => ({ message })), class_type: node?.class_type }
  }
  if (!Object.values(graph).some((node) => OUTPUT_NODES.has(node.class_type))) return { message: "Prompt has no outputs", errors }
  return Object.keys(errors).length ? { message: "Prompt outputs failed validation", errors } : undefined
}

async function work() {
  for (;;) {
    const job = pending.shift()
    if (!job) {
      await sleep(100)
      continue
    }
    running = job
    log("run", job.id, Object.keys(job.graph).length, "nodes")
    const start = Date.now()
    while (Date.now() - start < JOB_MS && !job.interrupted) await sleep(50)
    const messages = [["execution_start", { prompt_id: job.id, timestamp: start }]]
    try {
      if (job.interrupted) throw Object.assign(new Error("interrupted"), { interrupted: true })
      const outputs = {}
      let hue = 40
      for (const [id, node] of Object.entries(job.graph)) {
        if (!OUTPUT_NODES.has(node.class_type)) continue
        const made = await render(job.graph, id, (hue += 70))
        outputs[id] = { [made.field]: [made.entry], ...(made.animated ? { animated: [true] } : {}) }
      }
      messages.push(["execution_success", { prompt_id: job.id, timestamp: Date.now() }])
      history.set(job.id, { prompt: [job.number, job.id, job.graph, {}, []], outputs, status: { status_str: "success", completed: true, messages } })
      log("done", job.id, `${Date.now() - start} ms`)
    } catch (error) {
      messages.push(
        error.interrupted
          ? ["execution_interrupted", { prompt_id: job.id, node_id: "1", node_type: "KSampler", executed: [] }]
          : ["execution_error", { prompt_id: job.id, node_id: "1", node_type: "FakeComfy", exception_message: String(error.message).slice(0, 400) }]
      )
      history.set(job.id, { prompt: [job.number, job.id, job.graph, {}, []], outputs: {}, status: { status_str: "error", completed: false, messages } })
      log(error.interrupted ? "interrupted" : "failed", job.id, error.message)
    }
    running = undefined
  }
}

// ------------------------------------------------------------- server

const entry = (job) => [job.number, job.id, {}, { client_id: job.client }, []]

async function body(request) {
  const chunks = []
  for await (const chunk of request) chunks.push(chunk)
  return Buffer.concat(chunks)
}

function send(response, status, value) {
  const text = value === undefined ? "" : JSON.stringify(value)
  response.writeHead(status, { "Content-Type": "application/json" })
  response.end(text)
}

const server = createServer(async (request, response) => {
  const url = new URL(request.url, `http://127.0.0.1:${PORT}`)
  try {
    if (request.method === "GET" && url.pathname === "/queue") {
      return send(response, 200, { queue_running: running ? [entry(running)] : [], queue_pending: pending.map(entry) })
    }
    if (request.method === "POST" && url.pathname === "/queue") {
      const data = JSON.parse((await body(request)).toString() || "{}")
      for (const id of data.delete ?? []) {
        const index = pending.findIndex((job) => job.id === id)
        if (index >= 0) {
          pending.splice(index, 1)
          log("dequeued", id)
        }
      }
      if (data.clear) pending.length = 0
      return send(response, 200, {})
    }
    if (request.method === "POST" && url.pathname === "/prompt") {
      const data = JSON.parse((await body(request)).toString())
      const problem = validate(data.prompt)
      if (problem) {
        log("refused", problem.message, JSON.stringify(problem.errors).slice(0, 300))
        return send(response, 400, { error: { type: "prompt_outputs_failed_validation", message: problem.message, details: "" }, node_errors: problem.errors })
      }
      const job = { id: randomUUID(), number: counter++, graph: data.prompt, client: data.client_id }
      writeFileSync(path.join(DIR, "graphs", `${String(job.number).padStart(4, "0")}_${job.id}.json`), JSON.stringify(data.prompt, null, 1))
      pending.push(job)
      log("queued", job.id, `client ${job.client}`)
      return send(response, 200, { prompt_id: job.id, number: job.number, node_errors: {} })
    }
    if (request.method === "GET" && url.pathname.startsWith("/history")) {
      const id = url.pathname.split("/")[2]
      if (!id) return send(response, 200, Object.fromEntries(history))
      return send(response, 200, history.has(id) ? { [id]: history.get(id) } : {})
    }
    if (request.method === "GET" && url.pathname === "/view") {
      const type = url.searchParams.get("type") ?? "output"
      const root = path.join(DIR, type === "input" ? "input" : "output")
      const file = path.resolve(root, url.searchParams.get("subfolder") ?? "", url.searchParams.get("filename") ?? "")
      if (!file.startsWith(root + path.sep) || !existsSync(file) || !statSync(file).isFile()) return send(response, 404, { error: "not found" })
      response.writeHead(200, { "Content-Type": file.endsWith(".png") ? "image/png" : "video/mp4" })
      return response.end(readFileSync(file))
    }
    if (request.method === "POST" && url.pathname === "/upload/image") {
      const form = await new Request(url, { method: "POST", headers: request.headers, body: await body(request) }).formData()
      const image = form.get("image")
      const subfolder = String(form.get("subfolder") ?? "")
      if (!(image instanceof File) || !/^[A-Za-z0-9._-]+$/.test(image.name) || !/^[A-Za-z0-9_-]*$/.test(subfolder)) {
        return send(response, 400, { error: "bad upload" })
      }
      mkdirSync(path.join(DIR, "input", subfolder), { recursive: true })
      writeFileSync(path.join(DIR, "input", subfolder, image.name), Buffer.from(await image.arrayBuffer()))
      probes.delete(inputFile(path.join(subfolder, image.name)))
      log("upload", `${subfolder}/${image.name}`)
      return send(response, 200, { name: image.name, subfolder, type: "input" })
    }
    if (request.method === "POST" && url.pathname === "/free") {
      await body(request)
      log("free")
      response.writeHead(200)
      return response.end()
    }
    if (request.method === "POST" && url.pathname === "/interrupt") {
      const data = JSON.parse((await body(request)).toString() || "{}")
      if (running && (!data.prompt_id || data.prompt_id === running.id)) {
        running.interrupted = true
        log("interrupt", running.id)
      }
      response.writeHead(200)
      return response.end()
    }
    if (request.method === "GET" && url.pathname.startsWith("/object_info/")) {
      const name = decodeURIComponent(url.pathname.slice("/object_info/".length))
      if (!KNOWN.has(name)) return send(response, 200, {})
      const required = name === "ImageScaleToTotalPixels" ? { resolution_steps: ["INT", { default: 1 }] } : {}
      return send(response, 200, { [name]: { input: { required }, name } })
    }
    send(response, 404, { error: `fake ComfyUI has no ${request.method} ${url.pathname}` })
  } catch (error) {
    log("error", request.method, url.pathname, error.message)
    send(response, 500, { error: error.message })
  }
})

server.listen(PORT, "127.0.0.1", () => log(`fake ComfyUI on http://127.0.0.1:${PORT}, folder ${DIR}, ${JOB_MS} ms per job`))
void work()

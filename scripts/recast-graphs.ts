/**
 * Prints Recast's ComfyUI graph (lib/recast/graphs.ts) for engines.py's
 * arguments, so it can be diffed against the graphs that ran on the GPU
 * (~/open-studio-local/swap/engines.py; its out/<tag>.json keep the graph under "graph").
 *
 *   node --experimental-strip-types scripts/recast-graphs.ts <mask|swap|restyle|upscale> --video V --tag T [engines.py options]
 *   node --experimental-strip-types scripts/recast-graphs.ts --from-json out/<tag>.json      rebuild from a run's recorded args and compare
 *
 * engines.py options: --points JSON --neg JSON --ref R --first F --mask-video M --mask-skip N --prev P
 * --prev-frames N --overlap N --prompt S --negative S --invert --expand N --control canny|soft --seed N
 * --steps N --cfg F --shift F --sampler S --scheduler S --lora S --lora-strength F --strength F --height N --decode-tile N.
 * The clip's size and frame count are probed with ffprobe as engines.py does, unless --width W --source-height H
 * --frames N are given. Picture names are engines.py's ("swap/<tag>_ref<ext>", "swap/<tag>_first<ext>").
 * Needs Node 22.6+ (type stripping); no other dependencies.
 */
import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import path from "node:path"

export {}

const graphs = (await import(new URL("../lib/recast/graphs.ts", import.meta.url).href)) as typeof import("../lib/recast/graphs")

type Args = Record<string, string | boolean>

function parse(argv: string[]) {
  const args: Args = {}
  const positional: string[] = []
  for (let index = 0; index < argv.length; index++) {
    const item = argv[index]
    if (!item.startsWith("--")) {
      positional.push(item)
      continue
    }
    const key = item.slice(2)
    const next = argv[index + 1]
    if (key === "invert" || next === undefined || next.startsWith("--")) args[key] = true
    else {
      args[key] = next
      index++
    }
  }
  return { args, positional }
}

function probe(video: string) {
  const out = execFileSync(
    "ffprobe",
    ["-v", "error", "-count_frames", "-select_streams", "v", "-show_entries", "stream=nb_read_frames,width,height", "-of", "json", video],
    { encoding: "utf8" }
  )
  const stream = JSON.parse(out).streams[0]
  return { width: Number(stream.width), height: Number(stream.height), frames: Number(stream.nb_read_frames) }
}

/** The graph for engines.py-style arguments. `cwd` resolves relative paths (engines.py uses os.path.abspath). */
function build(mode: string, args: Args, cwd: string, known?: { width: number; height: number; frames: number }) {
  const str = (key: string) => (typeof args[key] === "string" ? (args[key] as string) : undefined)
  const num = (key: string, fallback: number) => (str(key) !== undefined ? Number(str(key)) : fallback)
  const abs = (value: string) => path.resolve(cwd, value)
  const video = str("video")
  const tag = str("tag")
  if (!video || !tag) throw new Error("--video and --tag are required")
  const size =
    known ??
    (str("width") && str("source-height") && str("frames")
      ? { width: num("width", 0), height: num("source-height", 0), frames: num("frames", 0) }
      : probe(abs(video)))
  const L = size.frames - ((size.frames - 1) % 4)
  const prefix = `swap/${tag}`
  const imageName = (file: string | undefined, stem: string) => (file ? `swap/${tag}_${stem}${path.extname(file)}` : undefined)
  const points = (key: string) => (str(key) ? (JSON.parse(str(key)!) as { x: number; y: number }[]) : undefined)
  const vace = {
    prompt: str("prompt") ?? "",
    negative: str("negative") ?? graphs.DEFAULT_NEGATIVE,
    seed: num("seed", 42),
    steps: num("steps", 4),
    cfg: num("cfg", 1.0),
    shift: num("shift", 8.0),
    sampler: str("sampler") ?? "lcm",
    scheduler: str("scheduler") ?? "simple",
    lora: str("lora") ?? graphs.VACE_FILES.lora,
    loraStrength: num("lora-strength", 1.0),
    strength: num("strength", 1.0),
  }
  const keep = {
    prev: str("prev") ? abs(str("prev")!) : undefined,
    prevFrames: num("prev-frames", 81),
    overlap: num("overlap", 5),
    first: imageName(str("first"), "first"),
  }
  switch (mode) {
    case "mask":
      return graphs.buildMaskGraph({ video: abs(video), points: points("points") ?? [], negative: points("neg"), prefix })
    case "swap":
      return graphs.buildSwapGraph({
        ...vace,
        ...keep,
        video: abs(video),
        maskVideo: abs(str("mask-video") ?? ""),
        maskSkip: num("mask-skip", 0),
        width: size.width,
        height: size.height,
        frames: L,
        ref: imageName(str("ref"), "ref"),
        invert: args.invert === true,
        expand: num("expand", 12),
        prefix,
      })
    case "restyle":
      return graphs.buildRestyleGraph({
        ...vace,
        ...keep,
        video: abs(video),
        width: size.width,
        height: size.height,
        frames: L,
        control: str("control") === "soft" ? "soft" : "canny",
        ref: imageName(str("ref"), "ref"),
        prefix,
      })
    case "upscale":
      return graphs.buildUpscaleGraph({
        video: abs(video),
        sourceHeight: size.height,
        height: num("height", 1080),
        seed: num("seed", 42),
        decodeTile: num("decode-tile", 256),
        prefix,
      })
    default:
      throw new Error(`unknown mode ${mode}`)
  }
}

/** Paths where two JSON values differ (numbers compare by value: 16 == 16.0). */
function differences(a: unknown, b: unknown, at = ""): string[] {
  if (typeof a !== typeof b || Array.isArray(a) !== Array.isArray(b) || (a === null) !== (b === null)) {
    return [`${at || "/"}: ${JSON.stringify(a)} != ${JSON.stringify(b)}`]
  }
  if (a && typeof a === "object") {
    const keys = new Set([...Object.keys(a as object), ...Object.keys(b as object)])
    return [...keys].flatMap((key) =>
      differences((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key], `${at}/${key}`)
    )
  }
  return a === b ? [] : [`${at}: ${JSON.stringify(a)} != ${JSON.stringify(b)}`]
}

const { args, positional } = parse(process.argv.slice(2))
if (typeof args["from-json"] === "string") {
  // engines.py's out/<tag>.json: {mode, video (absolute), W, H, frames (L), args: {...}, graph}
  const meta = JSON.parse(readFileSync(args["from-json"], "utf8"))
  const recorded = meta.args as Record<string, unknown>
  const cli: Args = {}
  for (const [key, value] of Object.entries(recorded)) {
    if (value === null || value === false || value === undefined) continue
    cli[key.replace(/_/g, "-")] = value === true ? true : String(value)
  }
  // engines.py ran in some folder: its relative paths resolve against it (the recorded absolute video tells which).
  const relative = String(recorded.video)
  const cwd = path.isAbsolute(relative) ? "/" : String(meta.video).slice(0, -relative.length) || "/"
  // For swap/restyle, frames is engines.py's L (already 4k+1); for upscale and mask the graph does not use it.
  const graph = build(meta.mode, cli, cwd, { width: meta.W, height: meta.H, frames: meta.frames })
  const diff = differences(meta.graph, graph)
  if (diff.length) {
    console.log(`DIFFERENT (${diff.length}):\n${diff.join("\n")}`)
    process.exitCode = 1
  } else {
    console.log(`IDENTICAL: ${meta.mode} ${meta.tag} (${Object.keys(graph).length} nodes)`)
  }
} else {
  const mode = positional[0]
  if (!mode) {
    console.error("usage: recast-graphs.ts <mask|swap|restyle|upscale> --video V --tag T [...] | --from-json out/<tag>.json")
    process.exit(2)
  }
  console.log(JSON.stringify(build(mode, args, process.cwd()), null, 1))
}

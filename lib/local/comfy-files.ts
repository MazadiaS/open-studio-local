import { execFile } from "node:child_process"
import { homedir } from "node:os"
import path from "node:path"
import { promisify } from "node:util"

import type { OutputFile } from "@/lib/local/comfy"

/**
 * The one place the app touches ComfyUI's folders directly, for the 1080p
 * split: LoadLatent only
 * reads ComfyUI's input folder, so the saved .latent is copied there, and both
 * copies are removed afterwards. When ComfyUI's folders belong to another user
 * (OPENSTUDIO_COMFY_USER), cp/rm run as that user through `sudo -n` (never prompts). Names are checked and no
 * shell is involved.
 */

const COMFY_DIR = process.env.COMFYUI_DIR ?? path.join(homedir(), "ComfyUI")
/** Who owns ComfyUI's folders; unset or empty runs cp/rm as this user. */
const COMFY_USER = process.env.OPENSTUDIO_COMFY_USER ?? ""

const SAFE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/
const SAFE_SUBFOLDER = /^([A-Za-z0-9_-]+(\/[A-Za-z0-9_-]+)*)?$/

const run = promisify(execFile)

function asComfyUser(command: "cp" | "rm", args: string[]) {
  return COMFY_USER
    ? run("sudo", ["-n", "-u", COMFY_USER, command, ...args], { timeout: 60_000 })
    : run(command, args, { timeout: 60_000 })
}

function checkName(name: string) {
  if (!SAFE_NAME.test(name)) throw new Error(`Unexpected ComfyUI file name: ${name}`)
  return name
}

/** Where ComfyUI wrote an output file. */
export function outputPath(file: OutputFile) {
  if (file.type !== "output" || !SAFE_SUBFOLDER.test(file.subfolder)) {
    throw new Error(`Unexpected ComfyUI output location: ${file.type}/${file.subfolder}`)
  }
  return path.join(COMFY_DIR, "output", file.subfolder, checkName(file.filename))
}

/** A file in ComfyUI's input root, where LoadLatent lists files. */
export function inputPath(name: string) {
  return path.join(COMFY_DIR, "input", checkName(name))
}

/** Where an uploaded file sits in ComfyUI's input folder ("openstudio/<name>", as `uploadImage` returns it). */
export function uploadedPath(name: string) {
  const [folder, file, ...rest] = name.split("/")
  if (!file || rest.length || !SAFE_SUBFOLDER.test(folder)) throw new Error(`Unexpected ComfyUI upload name: ${name}`)
  return path.join(COMFY_DIR, "input", folder, checkName(file))
}

/** Copies a saved latent into the input root under `name`. */
export async function copyToInput(file: OutputFile, name: string) {
  await asComfyUser("cp", ["--", outputPath(file), inputPath(name)])
}

/** Deletes files from ComfyUI's folders; missing ones are fine. */
export async function removeComfyFiles(paths: string[]) {
  if (paths.length) await asComfyUser("rm", ["-f", "--", ...paths])
}

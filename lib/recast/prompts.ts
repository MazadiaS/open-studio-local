import { getScenePreset, getStylePreset } from "@/lib/recast/presets"
import type { Ref, RunSettings, Target } from "@/lib/recast/types"

/**
 * The texts Recast writes: the Qwen-Image-Edit instruction for a keyframe
 * (image 1 = the clip's first frame, images 2-3 = a reference sheet and/or a
 * style or place picture) and the short prompt the video model gets for every
 * window. The one place these are written, so a tested recipe replaces them here.
 */

const clean = (text: string) => text.replace(/\s+/g, " ").trim().replace(/[.\s]+$/, "")
const sentence = (text: string) => {
  const value = clean(text)
  return value ? `${value.charAt(0).toUpperCase()}${value.slice(1)}.` : ""
}
const join = (parts: string[]) => parts.filter(Boolean).join(" ")

const KEEP = "Keep the exact framing, the camera angle, every person's pose and every object in place."

function names(refs: Ref[]) {
  return refs.map((ref, index) => clean(ref.name) || `${ref.kind} ${index + 1}`)
}

function list(items: string[]) {
  if (items.length <= 1) return items.join("")
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`
}

/** The settings a keyframe or a run reads. */
type Settings = Pick<RunSettings, "prompt" | "style" | "styleRef" | "scene" | "cast">

/** Which picture goes into which Qwen image slot for a restyle keyframe (image 1 is the frame). */
export function restyleSlots(settings: Settings, refs: Ref[]) {
  const cast = settings.cast
    .map((id) => refs.find((ref) => ref.id === id))
    .filter((ref): ref is Ref => Boolean(ref))
    .slice(0, 4)
  const stylePicture = settings.styleRef ? refs.find((ref) => ref.id === settings.styleRef) : undefined
  let next = 2
  const castImage = cast.length ? next++ : undefined
  const styleImage = stylePicture ? next++ : undefined
  return { cast, castImage, stylePicture, styleImage }
}

/** Is there anything for a restyle keyframe to change? */
export function restyleHasChange(settings: Settings, refs: Ref[]) {
  const slots = restyleSlots(settings, refs)
  return Boolean(getStylePreset(settings.style) || slots.stylePicture || getScenePreset(settings.scene) || slots.cast.length || clean(settings.prompt))
}

/**
 * Does this restyle go through a keyframe? Only when there are characters to put in, a style picture, or a keyframe
 * the member made or uploaded. A style/scene/prompt alone is painted by VACE from the prompt over the clip's edges
 * (measured 2026-12-21: Qwen-Image-Edit barely changed a photo when asked for claymation; VACE from the prompt made
 * the whole clip clay).
 */
export function restyleUsesKeyframe(settings: Settings, refs: Ref[], hasKeyframe: boolean) {
  const { cast, stylePicture } = restyleSlots(settings, refs)
  return hasKeyframe || cast.length > 0 || Boolean(stylePicture)
}

/** Why a style-only restyle needs the member to say what is in the clip. */
export const DESCRIBE_THE_CLIP =
  "Without characters, a style picture or a keyframe, say in the prompt what is in the clip (who, what they do, where), e.g. “a man dances in a small shop”: the video model draws the clip's outlines as plain lines when it does not know what they are."

/**
 * The prompt of a text-only restyle: VACE has no keyframe, so the prompt says what is in the clip and how it looks,
 * in the order of the engine test that worked ("A stop-motion claymation film: a man made of modelling clay … dances
 * in a tiny clay model of a shop …"). Without the description the app run drew the edge map (2026-12-21).
 */
export function restyleTextPrompt(settings: Settings) {
  const style = getStylePreset(settings.style)
  const scene = getScenePreset(settings.scene)
  const what = clean(settings.prompt)
  return join([
    style ? sentence(`${style.keyframe.replace(/^Redraw the whole picture as /, "The whole clip is ").replace(/\.$/, "")}${what ? `: ${what}` : ""}`) : sentence(what),
    style ? sentence(`Every person and every object in it is made in this style: ${style.look}`) : "",
    scene ? sentence(`The scene is ${scene.place}`) : "",
    "Smooth natural motion, the same camera movement as the original clip.",
  ])
}

/** The Qwen-Image-Edit instruction that restyles the first frame. */
export function restyleKeyframePrompt(settings: Settings, refs: Ref[]) {
  const { cast, castImage, stylePicture, styleImage } = restyleSlots(settings, refs)
  const style = getStylePreset(settings.style)
  const scene = getScenePreset(settings.scene)
  const parts: string[] = []
  // The replacement first, worded like the keyframe that worked in the engine test (swap/make_inputs.sh):
  // "the person becomes X" after a restyle sentence gave a scarecrow on a pole twice out of two.
  if (cast.length === 1) {
    parts.push(
      `Replace the person in image 1 with ${names(cast)[0]} from image ${castImage}: the same pose, the same position and size in the frame, holding things the same way.`
    )
  } else if (cast.length > 1) {
    parts.push(
      `Replace the people in image 1 with the characters shown side by side in image ${castImage} (from left to right: ${list(names(cast))}): each one takes the pose, position and size in the frame of the person they replace.`
    )
  }
  if (stylePicture) {
    parts.push(
      `${cast.length ? "Then redraw" : "Redraw"} the whole picture in the visual style of image ${styleImage}: its colours, materials, lines and light.`
    )
  } else if (style) {
    parts.push(cast.length ? style.keyframe.replace(/^Redraw /, "Then redraw ") : style.keyframe)
  }
  if (scene) parts.push(`Move everything to ${scene.place}; the people stay where they are.`)
  parts.push(sentence(settings.prompt))
  parts.push(KEEP)
  return join(parts)
}

/** The prompt every restyle window gets (the look itself comes from the kept keyframe frames). */
export function restyleVideoPrompt(settings: Settings, refs: Ref[]) {
  const { cast } = restyleSlots(settings, refs)
  const style = getStylePreset(settings.style)
  const scene = getScenePreset(settings.scene)
  return join([
    sentence(style && !settings.styleRef ? style.look : ""),
    scene ? sentence(`in ${scene.place}`) : "",
    cast.length ? sentence(`with ${list(names(cast))}`) : "",
    sentence(settings.prompt),
    "Smooth natural motion, the same camera movement as the original clip.",
  ])
}

// ------------------------------------------------------------------ auto

/** Most references Auto takes. */
export const AUTO_MAX_REFS = 10

/**
 * Auto: which references go where. Characters, outfits and objects form one
 * sheet (image 2); the first place picture (or, without one, the first style
 * picture) is image 3. At most 10 references in all.
 */
export function autoPlan(refs: Ref[]) {
  const sheet = refs.filter((ref) => ref.kind === "character" || ref.kind === "outfit" || ref.kind === "object").slice(0, AUTO_MAX_REFS - 1)
  const third = refs.find((ref) => ref.kind === "location") ?? refs.find((ref) => ref.kind === "style")
  const used = [...sheet, ...(third ? [third] : [])].slice(0, AUTO_MAX_REFS)
  const unused = refs.filter((ref) => !used.includes(ref))
  return { sheet, third, used, unused }
}

export function autoKeyframePrompt(refs: Ref[], prompt: string) {
  const { sheet, third } = autoPlan(refs)
  const image3 = sheet.length ? 3 : 2
  const of = (kind: Ref["kind"]) => names(sheet.filter((ref) => ref.kind === kind))
  const parts: string[] = []
  if (sheet.length) {
    const changes = [
      of("character").length ? `the people become ${list(of("character"))}` : "",
      of("outfit").length ? `they wear ${list(of("outfit"))}` : "",
      of("object").length ? `${list(of("object"))} replace the matching objects` : "",
    ].filter(Boolean)
    parts.push(`Use the references shown side by side in image 2 (from left to right: ${list(names(sheet))}): ${changes.join("; ")}.`)
  }
  if (third?.kind === "location") parts.push(`Move everything to the place shown in image ${image3}; the people stay where they are.`)
  if (third?.kind === "style") parts.push(`Redraw the whole picture in the visual style of image ${image3}.`)
  parts.push(sentence(prompt))
  parts.push(KEEP)
  return join(parts)
}

export function autoVideoPrompt(refs: Ref[], prompt: string) {
  const { sheet, third } = autoPlan(refs)
  const of = (kind: Ref["kind"]) => names(sheet.filter((ref) => ref.kind === kind))
  const [people, clothes, things] = [of("character"), of("outfit"), of("object")]
  return join([
    people.length ? sentence(list(people)) : "",
    clothes.length ? sentence(`${people.length ? "Wearing" : "People wearing"} ${list(clothes)}`) : "",
    things.length ? sentence(`with ${list(things)}`) : "",
    third?.kind === "location" ? sentence(`in ${clean(third.name) || "the new place"}`) : "",
    sentence(prompt),
    "Smooth natural motion, the same camera movement as the original clip.",
  ])
}

// ------------------------------------------------------------------ swap

/** The refs of a target, in its order (missing ones skipped). */
export function targetRefs(target: Pick<Target, "refIds">, refs: Ref[]) {
  return target.refIds.map((id) => refs.find((ref) => ref.id === id)).filter((ref): ref is Ref => Boolean(ref))
}

/** What VACE is told for a swap window: what the target becomes, tied to the reference picture. */
export function swapPrompt(target: Pick<Target, "kind" | "prompt" | "refIds" | "label">, refs: Ref[]) {
  const what = clean(target.prompt) || list(names(targetRefs(target, refs))) || clean(target.label)
  switch (target.kind) {
    case "character":
      return join([sentence(what), "The character looks exactly like the one in the reference picture and moves like the person in the clip."])
    case "outfit":
      return join([sentence(`a person wearing ${what}`), "The clothes are the ones from the reference picture."])
    case "object":
      return join([sentence(what), "The object is the one from the reference picture."])
    case "location":
      // Without the last sentence VACE adds passers-by of its own (seen on the GPU in the bazaar test).
      return join([
        sentence(what),
        "The place is the one from the reference picture; the people in front stay as they are.",
        "Nobody else is in the picture.",
      ])
  }
}

/** What Wan2.2-Animate is told for a character pass (body + face). */
export function animatePrompt(target: Pick<Target, "prompt" | "refIds" | "label">, refs: Ref[]) {
  const what = clean(target.prompt) || list(names(targetRefs(target, refs))) || clean(target.label) || "a character"
  return sentence(`${what}, the character from the reference picture`)
}

import { getGenre, getStyle } from "@/lib/local/presets"
import { clock, FPS, h3Length, shortClock, shotFrames } from "@/lib/remake/sizes"
import type { Character, Line, Remake, Shot } from "@/lib/remake/types"

/**
 * The texts Scene Remake writes for each shot:
 * - keyframePrompt(): the Qwen-Image-Edit-2511 instruction that turns the
 *   shot's first frame into the new cast (image 1 = the frame, images 2-3 =
 *   reference pictures);
 * - renderPrompt(): H3's structured prompt for the shot (subject_definitions /
 *   summary / detailed_description with timed <d> lines / overall_soundscape /
 *   non_diegetic_music), in the format of ~/reel-match-h3/prompts/shot*.txt;
 * - motionPrompt(): the short Wan2.2-Animate text for one replaced character
 *   (motion transfer: one pass per character).
 * All describe ONLY the characters marked as in the shot: H3 invents any
 * character it is told about that is not in the frame.
 */

/** The characters marked as in a shot, in cast order (their subject numbers stay the same in every shot). */
export function shotCast(remake: Pick<Remake, "characters">, shot: Pick<Shot, "characters">) {
  return remake.characters
    .map((character, index) => ({ character, subject: index + 1 }))
    .filter(({ character }) => shot.characters.includes(character.id))
}

/**
 * Which reference picture goes to which image slot. Qwen-Image-Edit-Plus takes
 * three images: image 1 is always the frame, so two references at most (the
 * first reference of the first two cast members that have one).
 */
export function keyframeRefs(remake: Pick<Remake, "characters">, shot: Pick<Shot, "characters">) {
  const slots: { characterId: string; file: string; image: number }[] = []
  for (const { character } of shotCast(remake, shot)) {
    if (slots.length >= 2) break
    if (character.refs[0]) slots.push({ characterId: character.id, file: character.refs[0], image: slots.length + 2 })
  }
  return slots
}

const clean = (text: string) => text.replace(/\s+/g, " ").trim().replace(/[.\s]+$/, "")

/** "the man in the red shirt" → "the man in the red shirt"; empty → "a person". */
function who(character: Character) {
  return clean(character.original) || "a person"
}

function replacement(character: Character, image?: number) {
  const name = clean(character.name)
  const look = clean(character.look)
  const ref = image ? `the character shown in image ${image}` : ""
  return [name, look, ref].filter(Boolean).join(", ")
}

/**
 * The Qwen keyframe edit for one shot. The one place this text is written,
 * so a tested recipe can replace it here.
 */
export function keyframePrompt(
  remake: Pick<Remake, "characters" | "genre" | "style">,
  shot: Pick<Shot, "characters">
): string {
  const cast = shotCast(remake, shot)
  const refs = keyframeRefs(remake, shot)
  const style = getStyle(remake.style)
  const genre = getGenre(remake.genre)

  const swaps = cast.map(({ character }) => {
    const image = refs.find((ref) => ref.characterId === character.id)?.image
    return `Replace ${who(character)} in image 1 with ${replacement(character, image)}.`
  })
  const look = [style?.look, genre?.look].filter(Boolean).join("; ")

  return [
    ...swaps,
    style?.subjects ? `${style.subjects}` : "",
    look ? `Render the whole picture as ${look}.` : "",
    cast.length
      ? "Each new character takes the exact place, pose, gesture, head angle, size in frame and facing direction of the person they replace, and wears clothes that fit the same role."
      : "",
    "Keep the exact framing, camera angle, lens, background, set, props and lighting of image 1. Do not add or remove anyone; nobody else appears.",
  ]
    .filter(Boolean)
    .join(" ")
}

/** "English" for the <d>[English] ...</d> tag; whisper reports "en". */
function languageName(code: string | undefined) {
  const names: Record<string, string> = {
    en: "English", ru: "Russian", uz: "Uzbek", es: "Spanish", fr: "French", de: "German",
    it: "Italian", pt: "Portuguese", ja: "Japanese", ko: "Korean", zh: "Chinese", tr: "Turkish",
  }
  return names[code ?? "en"] ?? "English"
}

/** The transcript lines heard during a shot (they overlap its time), with times from the shot start. */
export function shotLines(remake: Pick<Remake, "lines">, shot: Pick<Shot, "start" | "end">) {
  return remake.lines
    .filter((line) => line.start < shot.end && line.end > shot.start)
    .map((line) => ({ line, at: Math.max(0, line.start - shot.start) }))
}

function aspectText(remake: Pick<Remake, "analysis">) {
  const crop = remake.analysis?.crop
  if (!crop) return ""
  const ratio = crop.w / crop.h
  return ratio >= 1 ? `${ratio.toFixed(2)}:1` : `1:${(1 / ratio).toFixed(2)}`
}

function speechLine(
  entry: { line: Line; at: number },
  cast: { character: Character; subject: number }[],
  characters: Character[],
  language: string
) {
  const text = entry.line.text.replace(/<\/?d>/g, "").trim()
  const inShot = cast.find(({ character }) => character.id === entry.line.speaker)
  const voice = (character: Character) => (clean(character.voice) ? ` in ${clean(character.voice)}` : "")
  let speaker: string
  if (inShot) {
    speaker = `<Subject ${inShot.subject}> says${voice(inShot.character)}`
  } else {
    // A speaker who is not in the shot is a voice off screen: never described,
    // or H3 would put them in the picture.
    const offscreen = characters.find((character) => character.id === entry.line.speaker)
    speaker = offscreen ? `A voice off screen says${voice(offscreen)}` : "A voice says"
  }
  return `From ${clock(entry.at)} ${speaker}: <d>[${language}] ${text}</d>`
}

/** H3's structured prompt for one shot (built at render time; the editor shows the same text). */
export function renderPrompt(
  remake: Pick<Remake, "characters" | "lines" | "genre" | "style" | "scene" | "analysis">,
  shot: Pick<Shot, "start" | "end" | "characters" | "description">
): string {
  const cast = shotCast(remake, shot)
  const style = getStyle(remake.style)
  const genre = getGenre(remake.genre)
  const language = languageName(remake.analysis?.speech?.language)
  // The clip H3 makes is the shot rounded up to 17k+5 frames.
  const seconds = h3Length(shotFrames(shot)) / FPS

  const subjects = cast.length
    ? cast
        .map(({ character, subject }) => {
          const parts = [clean(character.name), clean(character.look)].filter(Boolean).join(", ")
          return `<Subject ${subject}> is ${parts || "a character"}.`
        })
        .join(" ") + ` ${style?.subjects ? style.subjects + " " : ""}Only these characters appear; nobody else enters the frame.`
    : "Nobody is in the frame; no characters appear."

  const look = style?.look || "a film scene"
  const summary = [
    `${look}${genre?.look ? `, ${genre.look}` : ""}${aspectText(remake) ? `, ${aspectText(remake)}` : ""}`,
    clean(remake.scene) ? `${clean(remake.scene)}.` : "",
    cast.length ? "Mouths move only when that character speaks." : "",
  ]
    .filter(Boolean)
    .join(". ")
    .replace(/\.\./g, ".")

  const lines = shotLines(remake, shot).map((entry) =>
    speechLine(entry, cast, remake.characters, language)
  )
  const description = [
    `[Shot 1] 00:00.000-${shortClock(seconds)}.`,
    clean(shot.description) ? `${clean(shot.description)}.` : "",
    cast.length
      ? "Every character keeps the same face, colours and outfit as in the first frame."
      : "",
  ]
    .filter(Boolean)
    .join(" ")

  return [
    `subject_definitions: ${subjects}`,
    `summary: ${summary}`,
    `detailed_description: ${description}${lines.length ? "\n" + lines.join("\n") : ""}`,
    `overall_soundscape: ${genre?.soundscape ?? "the room sound of the original scene"}.`,
    `non_diegetic_music: ${genre?.music ?? "N/A"}`,
  ].join("\n\n")
}

/**
 * Wan2.2-Animate's text for one replaced character in one shot (motion
 * transfer). Short, like ~/reel-match-wan/run_wan_tests.sh: who they become,
 * the style, the place; the pose, face and timing come from the source clip.
 */
export function motionPrompt(
  remake: Pick<Remake, "lines" | "genre" | "style" | "scene">,
  shot: Pick<Shot, "start" | "end">,
  character: Character
): string {
  const style = getStyle(remake.style)
  const genre = getGenre(remake.genre)
  const subject = replacement(character) || "a character"
  const talking = shotLines(remake, shot).some(({ line }) => line.speaker === character.id)
  const parts = [
    subject.charAt(0).toUpperCase() + subject.slice(1),
    style && style.id !== "none" ? style.character ?? style.look : "",
    genre && genre.id !== "none" ? genre.look : "",
    clean(remake.scene),
    talking ? `talking${clean(character.voice) ? ` in ${clean(character.voice)}` : ""}` : "",
  ]
  return `${parts.filter(Boolean).join(", ")}.`
}

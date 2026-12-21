/**
 * Recast's style and scene presets, in our own words. A style has two texts:
 * `keyframe` is the Qwen-Image-Edit instruction that redraws the first frame
 * (lib/recast/prompts.ts adds the "keep the framing" sentence), `look` is the short fragment the video model gets for every window. A scene
 * is a place the clip is moved to.
 */

export type StylePreset = { id: string; label: string; keyframe: string; look: string }
export type ScenePreset = { id: string; label: string; place: string }

const style = (id: string, label: string, as: string, look: string): StylePreset => ({
  id,
  label,
  keyframe: `Redraw the whole picture as ${as}.`,
  look,
})

export const STYLES: StylePreset[] = [
  style("claymation", "Claymation", "a handmade clay stop-motion scene with soft fingerprints in the clay and warm studio light", "handmade clay stop-motion, soft clay textures, warm studio light"),
  style("3d-feature", "3D feature film", "a polished 3D animated feature film frame with soft global illumination and rounded, appealing shapes", "polished 3D animated feature, soft global illumination, rounded shapes"),
  style("anime", "Anime", "a hand-drawn Japanese anime frame with clean line art, flat cel shading and a painted background", "hand-drawn anime, clean line art, cel shading, painted background"),
  style("watercolor", "Watercolour", "a loose watercolour painting on textured paper with soft bleeding edges", "watercolour painting, soft bleeding edges, paper texture"),
  style("comic-ink", "Comic ink", "a comic book panel with bold black ink outlines, halftone dots and flat bright colours", "comic book art, bold ink outlines, halftone shading, flat colours"),
  style("pixel-art", "Pixel art", "detailed 16-bit pixel art with a limited colour palette and crisp square pixels", "16-bit pixel art, limited palette, crisp pixels"),
  style("oil-painting", "Oil painting", "a classical oil painting with visible brush strokes and rich, deep colours", "oil painting, visible brush strokes, rich colours"),
  style("pencil-sketch", "Pencil sketch", "a graphite pencil sketch on white paper with cross-hatched shading", "graphite pencil sketch, cross-hatching, white paper"),
  style("paper-cutout", "Paper cut-out", "a layered paper cut-out scene with visible paper edges and soft drop shadows between the layers", "layered paper cut-out, paper edges, soft shadows"),
  style("stained-glass", "Stained glass", "a stained glass window with thick dark lead lines and glowing coloured glass", "stained glass, dark lead lines, glowing coloured glass"),
  style("low-poly", "Low poly", "a low-poly 3D render made of flat-shaded triangles in a clean pastel palette", "low-poly 3D, flat-shaded triangles, pastel palette"),
  style("knitted", "Knitted wool", "a scene knitted from wool yarn, every surface made of visible stitches", "knitted wool yarn, visible stitches, soft fuzzy fibres"),
  style("neon-cyberpunk", "Neon city", "a rain-soaked neon city night scene with magenta and cyan glow and wet reflections", "neon night, magenta and cyan glow, wet reflections"),
  style("noir-bw", "Black-and-white noir", "a black-and-white film noir frame with hard shadows and high contrast", "black-and-white noir, hard shadows, high contrast"),
  style("film-1970s", "1970s film", "a 1970s film still with warm faded colours, soft grain and slight halation", "1970s film look, warm faded colours, film grain"),
  style("woodblock", "Woodblock print", "a traditional woodblock print with carved outlines, flat colour areas and paper grain", "woodblock print, carved outlines, flat colours, paper grain"),
  style("chalkboard", "Chalkboard", "a chalk drawing on a dark green chalkboard with dusty strokes", "chalk drawing on a dark chalkboard, dusty strokes"),
  style("toy-figures", "Toy figures", "a scene of small plastic toy figures with glossy moulded surfaces on a tabletop set", "plastic toy figures, glossy moulded surfaces, tabletop set"),
  style("sand-animation", "Sand animation", "a sand animation drawn in fine sand on a backlit glass table, warm amber light", "sand animation on a lit glass table, fine sand grains, amber light"),
  style("miniature-painting", "Miniature painting", "a detailed Eastern miniature painting with fine gold outlines, flat perspective and jewel-like colours", "Eastern miniature painting, fine gold outlines, jewel colours"),
]

export const SCENES: ScenePreset[] = [
  { id: "tashkent-bazaar", label: "Tashkent bazaar", place: "a busy covered bazaar in Tashkent with spice stalls, fruit piles and turquoise tiled arches" },
  { id: "mountain-village-snow", label: "Snowy mountain village", place: "a small mountain village under fresh snow, wooden houses and pine trees" },
  { id: "desert-caravan", label: "Desert caravan", place: "a sand desert at golden hour with a camel caravan and dunes behind" },
  { id: "space-station", label: "Space station", place: "the bright corridor of an orbital space station with a window onto the Earth" },
  { id: "underwater-reef", label: "Coral reef", place: "a sunlit coral reef underwater with fish, swaying plants and light rays" },
  { id: "rainy-neon-street", label: "Rainy neon street", place: "a narrow city street at night in the rain, neon signs and wet pavement" },
  { id: "castle-hall", label: "Castle hall", place: "a great stone castle hall with banners, torches and a long wooden table" },
  { id: "jungle-temple", label: "Jungle temple", place: "an overgrown stone temple deep in a green jungle, vines and mist" },
  { id: "sunny-beach", label: "Sunny beach", place: "a sunny sandy beach with palm trees and a turquoise sea" },
  { id: "old-library", label: "Old library", place: "an old library with tall wooden shelves, ladders and warm lamp light" },
  { id: "moon-surface", label: "Moon surface", place: "the grey surface of the Moon with craters and the black sky above" },
  { id: "autumn-park", label: "Autumn park", place: "a city park in autumn with orange leaves on the paths and low sun" },
]

export function getStylePreset(id: string) {
  return STYLES.find((preset) => preset.id === id)
}

export function getScenePreset(id: string) {
  return SCENES.find((preset) => preset.id === id)
}

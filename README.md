# OpenStudio — local edition

An AI video studio that runs entirely on one PC with an RTX 3060 (12 GB): no cloud services, no accounts, no API keys.

It started as Code With Antonio's open-source [OpenStudio](https://github.com/code-with-antonio/open-studio) (MIT,
tutorial: https://youtu.be/GOfzciFuyzE). Every cloud piece was swapped for a local one: video models run in ComfyUI,
jobs run in a worker inside the Next.js server, the database is an embedded Postgres (PGlite) and files sit in a folder.
The original README is kept in [docs/UPSTREAM_README.md](docs/UPSTREAM_README.md).

**Version 0.1.0 — first version.**

## What it does

| Screen | What you get | Local engine |
|---|---|---|
| Video → Create video | text → video, start frame, start + end frame; 3 s or 5 s, with sound | MiniMax H3 in ComfyUI (:8188); 480p ≈ 4–5 min per 5 s, 768p ≈ 15 min, 1080p two-pass ≈ 27 min |
| Studios → Cinema / Lipsync / Marketing | camera-rig prompts, a talking portrait, a product-photo ad | MiniMax H3 |
| Remake (`/remake`) | a film scene re-made shot by shot: cuts and transcript found automatically, characters replaced | Qwen-Image-Edit keyframes + H3, or Wan2.2-Animate motion transfer (:8190) |
| **Recast (`/recast`)** | **video → video**: upload a 4–30 s clip and reference pictures, get the same clip back changed | see below |

### Recast

- **Restyle**: the whole clip in a new look, keeping its motion and camera: 20 style presets, 12 scene presets, your own
  style picture, and up to 4 characters put in. With characters or a style picture the look comes from a keyframe (the
  first frame redrawn by Qwen-Image-Edit; re-roll or upload your own); with only a style, describe what is in the clip.
- **Swap**: click a person or thing on the first frame → SAM2 tracks it through the clip → VACE repaints just that area
  from your picture and the rest stays the original footage. Kinds: character, outfit, object, location (keeps the
  people, replaces the place); several targets run one after another. Characters can also use Wan2.2-Animate
  ("Body + face", not yet tested on the GPU).
- **Auto**: up to 10 pictures, no clicking.
- 1–4 versions per click, 480p or 720p / 1080p through the SeedVR2 3B upscaler, the clip's sound kept, Result / Side by
  side / Wipe compare, downloads, a GPU-time estimate before you start, cancel, resume after a restart, and Try again
  for a failed run (finished parts are kept).

Measured on the RTX 3060 through the app (6 s clip): swap at 480p 17 min; restyle with a character at 1080p 29 min.
Clips are worked in 81-frame windows at 16 fps (short edge 480) and joined; output is 16 fps.

## Requirements

- Linux, Node.js 22, ffmpeg/ffprobe, an NVIDIA GPU with 12 GB+ and ~32 GB RAM.
- ComfyUI with MiniMax H3 on `127.0.0.1:8188` (Create video, Studios, Remake re-animate).
- A second ComfyUI on `127.0.0.1:8190` for Qwen-Image-Edit, Wan2.1 VACE 14B (GGUF), SAM2, SeedVR2 3B and
  Wan2.2-Animate (Recast, Remake keyframes and motion transfer). The app starts and stops it itself and never runs it
  while H3 is busy. Screens whose models are missing say "not installed".
- Scene Remake's shot detection and transcript use a small Python helper package (`../remake`, faster-whisper +
  yt-dlp) that is not part of this repository.
- Model files are not included. Check each model's own licence before using its output (MiniMax H3, for one, restricts
  where its output may be used).

## Run it

```bash
npm ci
npm run build
OPENSTUDIO_DATA=/path/to/data npm start     # http://127.0.0.1:3077 (local only)
```

Settings (environment variables, all optional):

| Variable | Default | What |
|---|---|---|
| `OPENSTUDIO_DATA` | `../data` | database, uploads, results, logs |
| `COMFYUI_URL` | `http://127.0.0.1:8188` | the H3 ComfyUI |
| `COMFYUI_DIR`, `OPENSTUDIO_COMFY_USER` | `~/ComfyUI`, empty | its folder, and the user that owns it if not you (then `sudo -n -u` that user; H3 1080p copies latents there) |
| `OPENSTUDIO_QWEN_URL`, `OPENSTUDIO_QWEN_DIR` | `http://127.0.0.1:8190`, `~/ComfyUI-wan` | the second ComfyUI the app starts for Qwen / VACE / SAM2 / SeedVR2 / Wan-Animate |
| `OPENSTUDIO_FREE_AFTER_JOB` | `1` | unload ComfyUI's models after the last job so other programs get the RAM back |

The app has no login: keep it on 127.0.0.1 and reach it from another machine through an SSH tunnel
(`ssh -N -L 3077:127.0.0.1:3077 <host>`).

## Code map

- `lib/local/` — ComfyUI client and H3 graphs, the job worker, GPU lock, Qwen server start/stop, Wan-Animate graph.
- `lib/remake/`, `app/(app)/remake/` — Scene Remake.
- `lib/recast/`, `app/(app)/recast/`, `app/api/recasts/`, `components/recast/` — Recast (worker, graph builders, prompts,
  presets, sizes, estimate).
- `scripts/recast-graphs.ts` — rebuilds a Recast graph from a recorded engine run and diffs it; `scripts/fake-comfy.mjs`
  — a stand-in ComfyUI for offline tests.

## Use it fairly

Use clips you are allowed to use, and put in characters that are yours, in the public domain, or people who agreed;
the editor asks you to confirm that before generating.

## Licence

MIT — see [LICENSE](LICENSE) (the original OpenStudio licence).

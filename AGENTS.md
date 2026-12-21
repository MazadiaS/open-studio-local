<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Local edition

This is a local fork of OpenStudio that runs on one PC (RTX 3060 12 GB) with no cloud services.
It is bound to 127.0.0.1 and has one user. Keep the upstream UI; change the blocks below, not the screens.

## Data

All data is test data. No backwards compatibility is needed, and database migrations run without asking.

## Building blocks

When a prompt is big or vague, do not invent a solution. Pick the matching block below. Ask only if nothing here fits.

| Need | Use | How we use it here |
| --- | --- | --- |
| Framework | Next.js 16 | App Router in `app/`, route handlers in `app/api/`, `proxy.ts` instead of middleware. Read `node_modules/next/dist/docs/` first (see above). UI with shadcn (`components/ui`). |
| Video generation | ComfyUI on 127.0.0.1:8188 (shared with other programs; its folders may belong to another user, `OPENSTUDIO_COMFY_USER`) | `lib/local/comfy.ts` builds the MiniMax H3 graph and talks to ComfyUI's HTTP API only. Never restart ComfyUI, install nodes or write in ComfyUI's folders except through `lib/local/comfy-files.ts`; never cancel prompts that are not ours. Models and GPU-time estimates live in `lib/catalog.ts`. 1080p is two ComfyUI jobs (validated first with a standalone script): job A = half size → `MiniMaxH3LatentUpscaleWithModel` → 3-step refine → SaveLatent + SaveAudio; the worker copies the .latent into ComfyUI's input root (`lib/local/comfy-files.ts`, the only code that touches ComfyUI's folders: `sudo -n -u $OPENSTUDIO_COMFY_USER cp/rm` when set, checked names, no shell), waits for an empty queue, POST /free; job B = LoadLatent → VAEDecodeTiled (512/64/32/8) → silent mp4; `lib/local/export.ts` crops to 1920x1080, muxes the FLAC and normalises loudness (loudnorm I=-16:TP=-1.5, also for 480p/768p; `OPENSTUDIO_LOUDNORM=0` off). Offered only when `lib/local/quality.ts` finds the upscaler. |
| Durability, background jobs | `lib/local/worker.ts` | Started once per server from `instrumentation.ts`. Pending `generations` rows are the queue; one job at a time; the ComfyUI prompt id is kept in `run_id` so a restart resumes. Route handlers only insert rows and call `wakeWorker()`. |
| Database | PGlite (embedded Postgres) via Drizzle | `lib/db`, migrations in `drizzle/` (applied at startup). Data in `../data/db`. Only one process may open it: never start a second server or a separate worker on the same folder. |
| Files | Local disk | `lib/storage.ts`, under `../data/media`, served by `app/api/generations/[id]/file` with Range support. |
| Auth | none | `lib/server/session.ts` returns the one local member; `lib/local-auth.ts` stands in for Clerk's hooks. |
| Quality add-ons | `lib/local/quality.ts` | Upscale / interpolation steps switch on only when their models exist. Candidates and licences: see the README. Never download models without the owner's OK. |
| Logs | `lib/local/log.ts` | JSON lines in `../data/logs/app.log`. |

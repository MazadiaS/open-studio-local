<div align="center">

<img src="docs/logo.svg" alt="OpenStudio logo" width="104" height="104" />

# OpenStudio

### An open-source alternative to Higgsfield

Direct a scene, make a portrait talk or turn a product photo into a video ad.

[![Open the design in Paper](https://img.shields.io/badge/Open_the_design_in_Paper-D2FF32?style=for-the-badge)](https://app.paper.design/file/01M9VETDNEHEXA82T2TWYDW69P/Pa3)
[![Watch the full tutorial on YouTube](https://img.shields.io/badge/Watch_the_full_tutorial-FF0000?style=for-the-badge&logo=youtube&logoColor=white)](https://youtu.be/GOfzciFuyzE)

[![OpenStudio showing Cinema, Marketing and Lipsync studios](docs/openstudio.jpg)](https://youtu.be/GOfzciFuyzE)

**Tutorial sponsors**

[![Trigger.dev](https://img.shields.io/badge/Trigger.dev-121317?style=for-the-badge&labelColor=121317&color=41FF54)](https://cwa.run/trigger-3)
[![Greptile](https://img.shields.io/badge/Greptile-0B0B0B?style=for-the-badge)](https://cwa.run/greptile)
[![Firecrawl](https://img.shields.io/badge/Firecrawl-FF4C00?style=for-the-badge)](https://cwa.run/firecrawl)
[![Clerk](https://img.shields.io/badge/Clerk-6C47FF?style=for-the-badge&logo=clerk&logoColor=white)](https://cwa.run/clerk)
[![Sentry](https://img.shields.io/badge/Sentry-362D59?style=for-the-badge&logo=sentry&logoColor=white)](https://cwa.run/sentry)
[![Railway](https://img.shields.io/badge/Railway-0B0D0E?style=for-the-badge&logo=railway&logoColor=white)](https://cwa.run/railway)

<sub>I may earn referral rewards through the Railway link.</sub>

</div>

## 🎨 Follow along in Paper

I built OpenStudio with Claude Code, starting with the screens in [this Paper file](https://app.paper.design/file/01M9VETDNEHEXA82T2TWYDW69P/Pa3). This repo is the finished app. If you're building along with me, duplicate the file from **00 Start here** and copy the screens as you reach each chapter.

| In the tutorial | In Paper |
| --- | --- |
| [**03:09**](https://youtu.be/GOfzciFuyzE?t=189) · Design | **01** · Initial design |
| [**1:12:17**](https://youtu.be/GOfzciFuyzE?t=4337) · Adding studios | **02** · The big prompt → **03** · Studios & final updates |
| Whenever you need the images | **04** · Artwork |

## ✨ Features

- 🎬 **Cinema Studio** — Pick a genre, camera, lens and camera move for your shot.
- 🎙️ **Lipsync Studio** — Pair a portrait with speech to make a talking video.
- 📦 **Marketing Studio** — Upload a product photo and choose an ad format.
- 🎥 **Video editing** — Transfer motion from a reference clip or swap an object.
- 🖼️ **Image and audio generation** — Generate stills and voiceovers in the same workspace.
- 👥 **Team credits** — Share a balance across an organization and refund failed generations automatically.

## 🧱 Built with

| Tool | How I used it |
| --- | --- |
| Next.js 16 and React 19 | The studio interface and API routes |
| AI SDK and AI Gateway | [Models and credit costs](lib/catalog.ts) for each generation |
| [Trigger.dev](https://cwa.run/trigger-3) | [Background jobs](src/trigger/) that keep running when you close the tab |
| [Clerk](https://cwa.run/clerk) | Sign-in, organizations and subscriptions backed by a [credit ledger](lib/credits.ts) |
| [Railway](https://cwa.run/railway) | App hosting, [Postgres with Drizzle](lib/db/schema.ts) and [private media storage](lib/storage.ts) |
| [Sentry](https://cwa.run/sentry) | Error tracking in the web app and generation tasks |
| [Firecrawl](https://cwa.run/firecrawl) and [Greptile](https://cwa.run/greptile) | Research during development and pull request reviews |

## 🚀 Getting started

Use Node.js 22 LTS and npm.

```sh
git clone https://github.com/code-with-antonio/open-studio.git
cd open-studio
npm ci
```

### 1. Set up your services

- **Clerk** — Enable Organizations and require users to join or create one. For generation credits, enable organization billing and create plans with the slugs `studio` and `scale`. Use Clerk's test mode for local subscriptions.
- **Railway** — Create a PostgreSQL database and a private S3-compatible bucket. Use a database URL reachable from your machine and your worker.
- **Trigger.dev** — Create a project and replace the `project` value in [trigger.config.ts](trigger.config.ts) with your project reference.
- **AI Gateway** — Create a Vercel AI Gateway key. Generating media can incur real costs, even when Clerk billing is in test mode.

### 2. Configure the environment

Create `.env.local` in the project root and fill in your own values.

```dotenv
# Clerk
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=
CLERK_SECRET_KEY=
NEXT_PUBLIC_CLERK_SIGN_IN_URL=/sign-in
NEXT_PUBLIC_CLERK_SIGN_UP_URL=/sign-up

# PostgreSQL and bucket storage
DATABASE_URL=
AWS_ENDPOINT_URL=
AWS_DEFAULT_REGION=auto
AWS_S3_BUCKET_NAME=
AWS_ACCESS_KEY_ID=
AWS_SECRET_ACCESS_KEY=

# Trigger.dev and AI Gateway
TRIGGER_SECRET_KEY=
AI_GATEWAY_API_KEY=
```

Use the Trigger.dev development key locally. The worker also needs access to `DATABASE_URL`, the `AWS_*` variables and `AI_GATEWAY_API_KEY`. Configure them in Trigger.dev for deployed runs.

### 3. Start the app and worker

Apply the migrations and start Next.js.

```sh
npm run db:migrate
npm run dev
```

In a second terminal, start the Trigger.dev worker from the same directory.

```sh
npx trigger.dev@4.9.3 dev --env-file .env.local
```

Open [localhost:3000](http://localhost:3000), sign in and create an organization. If your balance is zero, choose a test plan on the [pricing page](http://localhost:3000/pricing). Generate a clip from the Video tab and follow the run in Trigger.dev.

## 🚢 Deployment

- Deploy the web app and the Trigger.dev tasks separately. Use the production Trigger.dev key on the web server and run the migrations against your production database.
- Point Clerk's billing webhook at `/api/webhooks/clerk` and set `CLERK_WEBHOOK_SIGNING_SECRET` on the web server. The [webhook handler](app/api/webhooks/clerk/route.ts) lists the subscription events to enable.
- For optional Sentry monitoring, set `NEXT_PUBLIC_SENTRY_DSN` and `SENTRY_DSN`. Replace the organization and project in [next.config.ts](next.config.ts) before configuring `SENTRY_AUTH_TOKEN` for source maps.

## 📄 License

[MIT](LICENSE) © 2026 Antonio Erdeljac

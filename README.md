# OpenStudio

OpenStudio is the Higgsfield-inspired app I built with Claude Code in my [Code With Antonio](https://www.youtube.com/@codewithantonio) tutorial. You can generate videos, images and speech, edit clips, and share a credit balance with your team.

## Follow along

**[Open the design in Paper](https://app.paper.design/file/01M9VETDNEHEXA82T2TWYDW69P/Pa3)**

Follow **00 Start here** to duplicate the file into your workspace. Use **01 Initial design** for the Design chapter at 03:09. When you reach **Adding studios** at 1:12:17, open **02 The big prompt** and **03 Studios & final updates**. You'll find the artwork on page 04.

This repo contains the finished app. If you're following the video from scratch, you can use the Paper file on its own and come back here to compare your implementation.

## Run locally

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
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=
CLERK_SECRET_KEY=
NEXT_PUBLIC_CLERK_SIGN_IN_URL=/sign-in
NEXT_PUBLIC_CLERK_SIGN_UP_URL=/sign-up

DATABASE_URL=
AWS_ENDPOINT_URL=
AWS_DEFAULT_REGION=auto
AWS_S3_BUCKET_NAME=
AWS_ACCESS_KEY_ID=
AWS_SECRET_ACCESS_KEY=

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

## Where to find things

| Tutorial topic | Source |
| --- | --- |
| Models and credit costs | [Model catalog](lib/catalog.ts) |
| Video generation and retries | [Background tasks](src/trigger/) |
| Database and storage | [Drizzle schema](lib/db/schema.ts) and [bucket helpers](lib/storage.ts) |
| Plans, charges and refunds | [Credit ledger](lib/credits.ts) |
| Cinema, lip sync and marketing | [Studios](app/(app)/studios/) |

## Before deploying

- Deploy the web app and the Trigger.dev tasks separately. Use the production Trigger.dev key on the web server and run the migrations against your production database.
- Point Clerk's billing webhook at `/api/webhooks/clerk` and set `CLERK_WEBHOOK_SIGNING_SECRET` on the web server. The [webhook handler](app/api/webhooks/clerk/route.ts) lists the subscription events to enable.
- For optional Sentry monitoring, set `NEXT_PUBLIC_SENTRY_DSN` and `SENTRY_DSN`. Replace the organization and project in [next.config.ts](next.config.ts) before configuring `SENTRY_AUTH_TOKEN` for source maps.

## License

[MIT](LICENSE) © 2026 Antonio Erdeljac

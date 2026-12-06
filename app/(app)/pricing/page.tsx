import { Suspense } from "react"
import type { Metadata } from "next"
import { PricingTable } from "@clerk/nextjs"

import { ScrollArea } from "@/components/ui/scroll-area"
import {
  CREDIT_USD,
  IMAGE_MODELS,
  MARGIN,
  SPEECH_MODELS,
  VIDEO_MODELS,
  formatCredits,
  toCredits,
} from "@/lib/catalog"

export const metadata: Metadata = { title: "Plans" }

const seedance = VIDEO_MODELS[0]
const wan = VIDEO_MODELS.find((model) => model.id.includes("wan"))!

/** What typical generations cost, worked out from the same prices we charge. */
const examples = [
  {
    label: `${wan.name} video · 5s · 720p`,
    credits: toCredits(5 * wan.usdPerSecond("720p", true)),
  },
  {
    label: `${seedance.name} video · 5s · 720p`,
    credits: toCredits(5 * seedance.usdPerSecond("720p", true)),
  },
  {
    label: `${IMAGE_MODELS[0].name} image`,
    credits: toCredits(IMAGE_MODELS[0].usdPerImage),
  },
  {
    label: `${SPEECH_MODELS[0].name} voiceover · 500 characters`,
    credits: toCredits(500 * SPEECH_MODELS[0].usdPerChar),
  },
]

export default function PricingPage() {
  return (
    <ScrollArea className="min-h-0 flex-1">
      <div className="flex flex-col items-center gap-8 px-4 pt-10 pb-12">
        <div className="flex flex-col items-center gap-2.5 text-center">
          <h1 className="font-heading text-[28px]/8 font-bold sm:text-[40px]/11 tracking-[-0.02em] uppercase">
            Plans for teams
          </h1>
          <p className="text-sm/5 text-muted-foreground">
            One shared pool of credits for your organization. Every member
            generates from it.
          </p>
        </div>

        <div className="w-full max-w-270">
          {/* The table reads the session, so it streams in. */}
          <Suspense>
            <PricingTable for="organization" newSubscriptionRedirectUrl="/credits" />
          </Suspense>
        </div>

        <section className="flex w-full max-w-270 flex-col gap-3.5 rounded-[16px] border bg-panel px-6 py-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-heading text-base font-bold uppercase">
              What a credit buys
            </h2>
            <p className="text-[13px] text-muted-foreground">
              1 credit is ${CREDIT_USD.toFixed(2)}. Generations cost the
              model&apos;s price plus {Math.round((MARGIN - 1) * 100)}%.
            </p>
          </div>
          <ul className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {examples.map((example) => (
              <li
                key={example.label}
                className="flex flex-col gap-1 rounded-[12px] bg-card p-3.5"
              >
                <span className="text-[13px] text-muted-foreground">
                  {example.label}
                </span>
                <span className="text-[15px] font-semibold">
                  {formatCredits(example.credits)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </ScrollArea>
  )
}

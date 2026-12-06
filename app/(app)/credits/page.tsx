import type { Metadata } from "next"

import { ScrollArea } from "@/components/ui/scroll-area"
import { CreditsOverview } from "@/components/credits-overview"

export const metadata: Metadata = { title: "Credits" }

export default function CreditsPage() {
  return (
    <ScrollArea className="min-h-0 flex-1">
      <div className="flex flex-col items-center px-4 pt-7 pb-12">
        <div className="flex w-full max-w-190 flex-col gap-3.5">
          <div className="flex flex-col gap-1.5 pb-1.5">
            <h1 className="font-heading text-[26px]/7.5 font-bold tracking-[-0.01em] uppercase">
              Credits
            </h1>
            <p className="text-sm text-muted-foreground">
              Your organization&apos;s shared balance and where it went
            </p>
          </div>
          <CreditsOverview />
        </div>
      </div>
    </ScrollArea>
  )
}

"use client"

import Link from "next/link"
import { SparkleIcon } from "lucide-react"

import { buttonVariants } from "@/components/ui/button"
import { useCredits } from "@/lib/credits-store"
import { cn } from "@/lib/utils"

/** The active organization's credit balance, linking to where it went. */
export function CreditsPill() {
  const balance = useCredits()

  return (
    <Link
      href="/credits"
      className={cn(
        buttonVariants({ variant: "secondary", size: "lg" }),
        "gap-1.75 px-3 text-[13px] font-semibold"
      )}
    >
      <SparkleIcon data-icon="inline-start" className="fill-primary text-primary" />
      {balance === null ? "–" : balance.toLocaleString()}
      <span className="font-medium text-muted-foreground max-lg:hidden">credits</span>
    </Link>
  )
}

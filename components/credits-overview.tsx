"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { useAuth } from "@clerk/nextjs"

import { buttonVariants } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import { Spinner } from "@/components/ui/spinner"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { formatCredits } from "@/lib/catalog"
import { formatTimestamp } from "@/components/studio/job-meta"
import { cn } from "@/lib/utils"

type Entry = {
  id: string
  type: "grant" | "charge" | "refund"
  amount: number
  description: string
  createdAt: number
}

type Overview = {
  balance: number
  plan: { name: string; credits: number } | null
  ledger: Entry[]
}

const ACTIONS = { grant: "Added", charge: "Spent", refund: "Refunded" }

function formatAmount(amount: number) {
  return `${amount < 0 ? "−" : "+"}${formatCredits(Math.abs(amount))}`
}

/** The organization's balance, plan and ledger. */
export function CreditsOverview() {
  const { isLoaded, orgId } = useAuth()
  const [overview, setOverview] = useState<Overview | null>(null)

  useEffect(() => {
    if (!orgId) return
    let current = true
    void fetch("/api/credits?ledger")
      .then((response) => (response.ok ? response.json() : null))
      .then((result) => {
        if (current) setOverview(result)
      })
      .catch(() => {})
    return () => {
      current = false
    }
  }, [orgId])

  if (isLoaded && !orgId) {
    return (
      <p className="text-sm text-muted-foreground">
        Sign in and choose an organization to see its credits.
      </p>
    )
  }

  if (!overview) return <Spinner className="size-6 text-muted-foreground" />

  const { balance, plan, ledger } = overview

  return (
    <>
      <div className="grid gap-3.5 sm:grid-cols-2">
        <Card>
          <CardHeader>
            <CardDescription>Credits left</CardDescription>
            <CardTitle className="flex items-baseline gap-2 font-heading text-[34px]/9 font-bold">
              {balance.toLocaleString()}
              {plan && (
                <span className="font-sans text-[13px] font-normal text-muted-foreground">
                  of {plan.credits.toLocaleString()} this period
                </span>
              )}
            </CardTitle>
          </CardHeader>
          {plan && (
            <CardContent>
              <Progress
                value={Math.min(100, (balance / plan.credits) * 100)}
                aria-label="Credits left this period"
              />
            </CardContent>
          )}
        </Card>

        <Card>
          <CardHeader>
            <CardDescription>Plan</CardDescription>
            <CardTitle className="font-heading text-[34px]/9 font-bold uppercase">
              {plan?.name ?? "Free"}
            </CardTitle>
            <CardAction>
              <Link
                href="/pricing"
                className={cn(buttonVariants({ size: "lg" }), "px-3.5 font-semibold")}
              >
                {plan ? "Change plan" : "Choose a plan"}
              </Link>
            </CardAction>
          </CardHeader>
          <CardContent className="text-[13px] text-muted-foreground">
            {plan
              ? `${plan.credits.toLocaleString()} credits added every month`
              : "No credits included. Pick a plan to start generating."}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Usage history</CardTitle>
        </CardHeader>
        <CardContent>
          {ledger.length === 0 ? (
            <p className="text-[13px] text-muted-foreground">
              Nothing yet. Credits you add and spend are listed here.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Credits</TableHead>
                  <TableHead>For</TableHead>
                  <TableHead>Action</TableHead>
                  <TableHead className="text-right">Date</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {ledger.map((entry) => (
                  <TableRow key={entry.id}>
                    <TableCell
                      className={cn(
                        "font-semibold",
                        entry.type !== "charge" && "text-primary"
                      )}
                    >
                      {formatAmount(entry.amount)}
                    </TableCell>
                    <TableCell>{entry.description}</TableCell>
                    <TableCell className="text-soft">
                      {ACTIONS[entry.type]}
                    </TableCell>
                    <TableCell className="text-right text-muted-foreground">
                      {formatTimestamp(entry.createdAt)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </>
  )
}

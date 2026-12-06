import { clerkClient } from "@clerk/nextjs/server"
import { desc, eq, sql } from "drizzle-orm"

import { getDb } from "@/lib/db"
import { creditLedger } from "@/lib/db/schema"

/** Credits each paid organization plan adds per billing period, by plan slug. */
export const PLAN_CREDITS: Record<string, number> = {
  studio: 5_000,
  scale: 22_000,
}

type Db = ReturnType<typeof getDb>
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0]

export class InsufficientCreditsError extends Error {
  constructor(
    public balance: number,
    public cost: number
  ) {
    super(
      `This needs ${cost} credits and your organization has ${balance}. Add credits to continue.`
    )
  }
}

export async function getBalance(orgId: string, db: Db | Tx = getDb()) {
  const [row] = await db
    .select({ balance: sql<number>`coalesce(sum(${creditLedger.amount}), 0)::int` })
    .from(creditLedger)
    .where(eq(creditLedger.orgId, orgId))
  return row.balance
}

/**
 * Charges the organization inside `tx`, or throws when it cannot afford it.
 * The lock makes concurrent charges for one organization take turns, so two
 * requests cannot both spend the same balance.
 */
export async function charge(
  tx: Tx,
  entry: {
    orgId: string
    userId: string
    generationId: string
    credits: number
    description: string
  }
) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${entry.orgId}))`)

  const balance = await getBalance(entry.orgId, tx)
  if (balance < entry.credits) {
    throw new InsufficientCreditsError(balance, entry.credits)
  }

  await tx.insert(creditLedger).values({
    orgId: entry.orgId,
    userId: entry.userId,
    type: "charge",
    amount: -entry.credits,
    description: entry.description,
    generationId: entry.generationId,
    key: `charge:${entry.generationId}`,
  })
}

/**
 * Gives back what a generation was charged. Safe to call more than once: the
 * key lets only the first refund through.
 */
export async function refund(
  generation: { id: string; orgId: string; userId: string; credits: number },
  db: Db | Tx = getDb()
) {
  if (generation.credits <= 0) return

  await db
    .insert(creditLedger)
    .values({
      orgId: generation.orgId,
      userId: generation.userId,
      type: "refund",
      amount: generation.credits,
      description: "Refund for a failed generation",
      generationId: generation.id,
      key: `refund:${generation.id}`,
    })
    .onConflictDoNothing({ target: creditLedger.key })
}

/** How many months of a billing period have started, counting the first. */
function monthsBegun(periodStart: number) {
  const start = new Date(periodStart)
  const now = new Date()
  const months =
    (now.getFullYear() - start.getFullYear()) * 12 +
    now.getMonth() -
    start.getMonth() -
    (now.getDate() < start.getDate() ? 1 : 0)
  return Math.min(12, Math.max(0, months) + 1)
}

/**
 * Adds the plan's credits for the current billing period, once. Clerk owns
 * the subscription; this reads it and records the grant under a key made of
 * the subscription item, its period and the month, so calling it on every page view, and
 * from the billing webhook, grants each paid month exactly once.
 */
export async function syncPlanCredits(orgId: string) {
  const clerk = await clerkClient()
  const subscription = await clerk.billing
    .getOrganizationBillingSubscription(orgId)
    // An organization that never opened billing has no subscription yet.
    .catch(() => null)
  if (!subscription) return null

  let plan: { name: string; credits: number } | null = null

  for (const item of subscription.subscriptionItems) {
    const credits = PLAN_CREDITS[item.plan?.slug ?? ""]
    if (!credits || item.status !== "active") continue

    // Credits arrive monthly even on annual billing, so each month of the
    // period that has begun gets its own grant.
    const months = monthsBegun(item.periodStart)
    await getDb()
      .insert(creditLedger)
      .values(
        Array.from({ length: months }, (_, month) => ({
          orgId,
          type: "grant" as const,
          amount: credits,
          description: `${item.plan!.name} plan credits`,
          key: `grant:${item.id}:${item.periodStart}:${month}`,
        }))
      )
      .onConflictDoNothing({ target: creditLedger.key })
    plan = { name: item.plan!.name, credits }
  }

  /** The paid plan the organization is on, if any. */
  return plan
}

/** The organization's most recent ledger entries, newest first. */
export function listLedger(orgId: string, limit = 100) {
  return getDb()
    .select()
    .from(creditLedger)
    .where(eq(creditLedger.orgId, orgId))
    .orderBy(desc(creditLedger.createdAt))
    .limit(limit)
}

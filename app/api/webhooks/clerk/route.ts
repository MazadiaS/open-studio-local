import { verifyWebhook } from "@clerk/nextjs/webhooks"
import type { NextRequest } from "next/server"

import { syncPlanCredits } from "@/lib/credits"

/**
 * Clerk billing events. When an organization's subscription starts or renews,
 * its plan credits are added to the ledger. The grant is keyed by billing
 * period, so a redelivered event adds nothing.
 */
export async function POST(request: NextRequest) {
  let event
  try {
    event = await verifyWebhook(request)
  } catch (error) {
    console.error("Webhook verification failed", error)
    return new Response("Verification failed", { status: 400 })
  }

  if (
    event.type === "subscription.created" ||
    event.type === "subscription.updated" ||
    event.type === "subscription.active" ||
    event.type === "subscriptionItem.active" ||
    event.type === "subscriptionItem.updated"
  ) {
    const orgId = event.data.payer?.organization_id
    if (orgId) await syncPlanCredits(orgId)
  }

  return new Response("OK")
}

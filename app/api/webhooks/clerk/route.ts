import { verifyWebhook } from "@clerk/nextjs/webhooks"
import { NextRequest } from "next/server"

import { syncPlanCredits } from "@/lib/credits"

/** Clerk's events are a few kilobytes; nothing larger is read. */
const MAX_BODY_BYTES = 1024 * 1024

/** Reads the body, giving up as soon as it passes the limit. */
async function readBody(request: Request) {
  if (Number(request.headers.get("content-length")) > MAX_BODY_BYTES) return null
  if (!request.body) return new Uint8Array()

  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > MAX_BODY_BYTES) {
      await reader.cancel()
      return null
    }
    chunks.push(value)
  }
  return Buffer.concat(chunks)
}

/**
 * Clerk billing events. When an organization's subscription starts or renews,
 * its plan credits are added to the ledger. The grant is keyed by billing
 * period, so a redelivered event adds nothing.
 */
export async function POST(request: Request) {
  // This route takes requests from anyone, and verifying one means holding
  // its whole body, so the size is capped before the signature is checked.
  const body = await readBody(request).catch(() => null)
  if (!body) return new Response("Request body too large.", { status: 413 })

  let event
  try {
    event = await verifyWebhook(
      new NextRequest(request.url, {
        method: "POST",
        headers: request.headers,
        body,
      })
    )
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

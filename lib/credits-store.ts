"use client"

import { useEffect, useSyncExternalStore } from "react"
import { useAuth } from "@clerk/nextjs"

let balance: number | null = null
const listeners = new Set<() => void>()

function setBalance(next: number | null) {
  balance = next
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Only the latest load may write, so a slow one cannot undo a newer one. */
let latestLoad = 0

/** Reloads the active organization's credit balance. */
export async function refreshCredits() {
  const load = ++latestLoad
  try {
    const response = await fetch("/api/credits")
    const result: { balance: number } | null = response.ok
      ? await response.json()
      : null
    if (load === latestLoad) setBalance(result ? result.balance : null)
  } catch {
    // Offline or interrupted; the balance already shown stays.
  }
}

/** The active organization's credits, or null while unknown or signed out. */
export function useCredits() {
  const { orgId } = useAuth()

  useEffect(() => {
    // Either way, a load still out for the previous organization is dropped.
    if (orgId) {
      void refreshCredits()
    } else {
      latestLoad++
      setBalance(null)
    }
  }, [orgId])

  return useSyncExternalStore(
    subscribe,
    () => balance,
    () => null
  )
}

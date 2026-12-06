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

/** Reloads the active organization's credit balance. */
export async function refreshCredits() {
  try {
    const response = await fetch("/api/credits")
    if (!response.ok) return setBalance(null)
    const result: { balance: number } = await response.json()
    setBalance(result.balance)
  } catch {
    // Offline or interrupted; the balance already shown stays.
  }
}

/** The active organization's credits, or null while unknown or signed out. */
export function useCredits() {
  const { orgId } = useAuth()

  useEffect(() => {
    if (orgId) void refreshCredits()
    else setBalance(null)
  }, [orgId])

  return useSyncExternalStore(
    subscribe,
    () => balance,
    () => null
  )
}

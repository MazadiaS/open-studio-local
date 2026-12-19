"use client"

/**
 * Local edition stand-ins for the two Clerk hooks the studio uses. There are
 * no accounts: the one local member is always signed in, in one organization.
 */
const AUTH = {
  isLoaded: true,
  isSignedIn: true,
  userId: "local-user",
  orgId: "local",
} as const

export function useAuth() {
  return AUTH
}

const CLERK = {
  /** Never needed: nobody is ever signed out. */
  openSignIn() {},
}

export function useClerk() {
  return CLERK
}

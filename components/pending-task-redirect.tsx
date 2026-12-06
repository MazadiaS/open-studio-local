"use client"

import { RedirectToTasks, useClerk } from "@clerk/nextjs"

/**
 * A signed-in user who has not chosen an organization yet has a pending
 * session, which the rest of the app treats as signed out. This sends them to
 * finish the step instead of leaving them on a page that asks them to sign in.
 */
export function PendingTaskRedirect() {
  const clerk = useClerk()

  return clerk.session?.currentTask ? <RedirectToTasks /> : null
}

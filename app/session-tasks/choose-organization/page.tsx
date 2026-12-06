import { Suspense } from "react"
import { TaskChooseOrganization } from "@clerk/nextjs"

/**
 * Every member works inside an organization, which owns the credits and the
 * library. Clerk sends signed-in users without one here to create or join it.
 */
export default function ChooseOrganizationPage() {
  return (
    <div className="flex min-h-screen items-center justify-center">
      <Suspense>
        <TaskChooseOrganization redirectUrlComplete="/" />
      </Suspense>
    </div>
  )
}

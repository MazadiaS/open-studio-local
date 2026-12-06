import { auth } from "@clerk/nextjs/server"

/**
 * The signed-in member and their active organization. Everything in the
 * studio belongs to an organization, so a request without one is refused.
 */
export async function requireMember() {
  const { isAuthenticated, userId, orgId } = await auth()

  if (!isAuthenticated) {
    return { error: Response.json({ error: "Sign in first." }, { status: 401 }) }
  }
  if (!orgId) {
    return {
      error: Response.json(
        { error: "Choose an organization first." },
        { status: 403 }
      ),
    }
  }
  return { userId, orgId }
}

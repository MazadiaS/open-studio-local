/**
 * Local edition: one person on one PC, no accounts. Every request is the same
 * local member of the same local organization, so the rest of the code keeps
 * its upstream shape (rows are still scoped by org and user).
 */
export const LOCAL_USER_ID = "local-user"
export const LOCAL_ORG_ID = "local"

export async function requireMember(): Promise<
  { error: Response; userId?: undefined; orgId?: undefined } | { error?: undefined; userId: string; orgId: string }
> {
  return { userId: LOCAL_USER_ID, orgId: LOCAL_ORG_ID }
}

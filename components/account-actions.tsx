import { CreditsPill } from "@/components/credits-pill"

/**
 * Local edition: no sign-in, plans or organizations. What is left is the GPU
 * status pill. Shared by the top navbar and the studio shell, which has none.
 */
export function AccountActions() {
  return <CreditsPill />
}

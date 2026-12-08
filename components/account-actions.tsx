import { Suspense } from "react"
import Link from "next/link"
import {
  OrganizationSwitcher,
  Show,
  SignInButton,
  SignUpButton,
  UserButton,
} from "@clerk/nextjs"

import { CreditsPill } from "@/components/credits-pill"
import { Button, buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"

/**
 * Sign-in for visitors; credits, plans, organization and account for
 * members. Shared by the top navbar and the studio shell, which has none.
 */
export function AccountActions() {
  return (
    <>
      {/* Auth state is read from the request, so it streams in. */}
      <Suspense>
        <Show when="signed-out">
          <Link
            href="/pricing"
            className={cn(
              buttonVariants({ variant: "ghost", size: "lg" }),
              "px-3.5 font-semibold",
            )}
          >
            Pricing
          </Link>
          <SignInButton>
            <Button variant="ghost" size="lg" className="px-3.5 font-semibold">
              Sign in
            </Button>
          </SignInButton>
          <SignUpButton>
            <Button size="lg" className="px-3.5 font-semibold">
              Sign up
            </Button>
          </SignUpButton>
        </Show>
        <Show when="signed-in">
          <CreditsPill />
          <Link
            href="/pricing"
            className={cn(
              buttonVariants({ size: "lg" }),
              "px-3.5 text-[13px] font-semibold max-sm:hidden",
            )}
          >
            Upgrade
          </Link>
          <OrganizationSwitcher
            hidePersonal
            afterCreateOrganizationUrl="/"
            afterSelectOrganizationUrl="/"
          />
          <UserButton />
        </Show>
      </Suspense>
    </>
  )
}

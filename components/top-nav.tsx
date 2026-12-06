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
import { Logo } from "@/components/logo"
import { NavLink } from "@/components/nav-link"
import { Button, buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"

const navItemClass = cn(
  buttonVariants({ variant: "ghost" }),
  "rounded-md px-3 text-subtle data-active:bg-secondary data-active:text-foreground"
)

export function TopNav() {
  return (
    <header className="flex h-15 shrink-0 items-center justify-between gap-3 px-4">
      <div className="flex items-center gap-5">
        <Link href="/" className="rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
          {/* The mark alone until there is room for the name. */}
          <Logo className="max-lg:[&>span:last-child]:hidden" />
        </Link>
        <nav aria-label="Main" className="flex items-center gap-1 max-md:hidden">
          <NavLink href="/" exact className={navItemClass}>
            Explore
          </NavLink>
          <NavLink href="/video" className={navItemClass}>
            Video
          </NavLink>
          <NavLink href="/image" className={navItemClass}>
            Image
          </NavLink>
          <NavLink href="/audio" className={navItemClass}>
            Audio
          </NavLink>
        </nav>
      </div>
      <div className="flex items-center gap-2 sm:gap-2.5">
        {/* Auth state is read from the request, so it streams in. */}
        <Suspense>
          <Show when="signed-out">
            <Link
              href="/pricing"
              className={cn(
                buttonVariants({ variant: "ghost", size: "lg" }),
                "px-3.5 font-semibold"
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
                "px-3.5 text-[13px] font-semibold max-sm:hidden"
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
      </div>
    </header>
  )
}

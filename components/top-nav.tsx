import { Suspense } from "react"
import Link from "next/link"
import { Show, SignInButton, SignUpButton, UserButton } from "@clerk/nextjs"
import { FolderIcon, SearchIcon } from "lucide-react"

import { Logo } from "@/components/logo"
import { NavLink } from "@/components/nav-link"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group"
import { Kbd } from "@/components/ui/kbd"
import { cn } from "@/lib/utils"

const navItemClass = cn(
  buttonVariants({ variant: "ghost" }),
  "rounded-md px-3 text-subtle data-active:bg-secondary data-active:text-foreground"
)

export function TopNav() {
  return (
    <header className="flex h-15 shrink-0 items-center justify-between gap-4 px-4">
      <div className="flex items-center gap-5">
        <Link href="/" className="rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
          <Logo />
        </Link>
        <nav aria-label="Main" className="flex items-center gap-1">
          <NavLink href="/" exact className={navItemClass}>
            Explore
          </NavLink>
          <NavLink href="/video" className={navItemClass}>
            Video
          </NavLink>
          {/* Image and Audio have no screens yet. */}
          <Button variant="ghost" className={navItemClass}>
            Image
          </Button>
          <Button variant="ghost" className={navItemClass}>
            Audio
          </Button>
        </nav>
      </div>
      <div className="flex items-center gap-2.5">
        <InputGroup className="h-9 w-55">
          <InputGroupAddon>
            <SearchIcon />
          </InputGroupAddon>
          <InputGroupInput placeholder="Search" aria-label="Search" />
          <InputGroupAddon align="inline-end" className="gap-0.75">
            <Kbd className="bg-raised text-[11px] text-subtle">⌘</Kbd>
            <Kbd className="bg-raised text-[11px] text-subtle">K</Kbd>
          </InputGroupAddon>
        </InputGroup>
        <Button variant="secondary" size="lg" className="gap-2 px-3.5 font-semibold">
          <FolderIcon data-icon="inline-start" className="fill-primary text-primary" />
          Assets
        </Button>
        {/* Auth state is read from the request, so it streams in. */}
        <Suspense>
          <Show when="signed-out">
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
            <UserButton />
          </Show>
        </Suspense>
      </div>
    </header>
  )
}

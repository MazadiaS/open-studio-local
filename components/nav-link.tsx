"use client"

import { Suspense } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"

type NavLinkProps = Omit<React.ComponentProps<typeof Link>, "href"> & {
  href: string
  /** Match the pathname exactly instead of also matching nested routes. */
  exact?: boolean
}

function ActiveLink({ href, exact, ...props }: NavLinkProps) {
  const pathname = usePathname()
  const active = exact
    ? pathname === href
    : pathname === href || pathname.startsWith(`${href}/`)

  return (
    <Link
      href={href}
      data-active={active ? "" : undefined}
      aria-current={active ? "page" : undefined}
      {...props}
    />
  )
}

/**
 * A link that marks itself with `data-active` when it points at the current
 * route. Style the active state with the `data-active:` variant.
 *
 * The pathname is unknown while a route with dynamic params is prerendered,
 * so the inactive link is the Suspense fallback.
 */
export function NavLink({ exact, ...props }: NavLinkProps) {
  return (
    <Suspense fallback={<Link {...props} />}>
      <ActiveLink exact={exact} {...props} />
    </Suspense>
  )
}

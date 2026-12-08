import type { Metadata } from "next"
import Image from "next/image"
import Link from "next/link"
import { ShapesIcon } from "lucide-react"

import { ScrollArea } from "@/components/ui/scroll-area"
import { STUDIOS } from "@/lib/studios"

export const metadata: Metadata = { title: "Studios" }

export default function StudiosPage() {
  return (
    <ScrollArea className="min-h-0 flex-1">
      <div className="mx-auto flex w-full max-w-288 flex-col gap-8 px-4 pt-6 pb-8 sm:gap-11 sm:pt-14">
        <div className="flex flex-col gap-3.5">
          <ShapesIcon aria-hidden="true" className="size-6.5" />
          <h1 className="font-heading text-[28px]/8 font-bold tracking-[-0.02em] uppercase sm:text-[40px]/11">
            Welcome to the <span className="text-primary">Studios</span>
          </h1>
          <p className="text-sm/5 text-muted-foreground">
            Workspaces built for one job each, so you never start from a blank
            prompt.
          </p>
        </div>

        <section className="flex flex-col gap-4.5">
          <h2 className="font-heading text-[22px]/6.5 font-bold tracking-[-0.01em] uppercase">
            All studios
          </h2>
          <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {STUDIOS.map((studio, index) => (
              <li key={studio.slug}>
                <Link
                  href={`/studios/${studio.slug}`}
                  className="group flex h-full flex-col gap-3.5 rounded-[18px] border bg-panel px-2.5 pt-2.5 pb-4 outline-none transition-colors hover:bg-card focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <div className="relative h-65 overflow-clip rounded-xl">
                    <Image
                      src={studio.image}
                      alt=""
                      fill
                      priority={index === 0}
                      sizes="(min-width: 1024px) 360px, (min-width: 640px) 50vw, 100vw"
                      className="object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5 px-1.5">
                    <h3 className="text-base/5 font-semibold">{studio.name}</h3>
                    <p className="text-[13px]/4.75 text-muted-foreground">
                      {studio.description}
                    </p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </ScrollArea>
  )
}

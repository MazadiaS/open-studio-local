import { Suspense } from "react"
import type { Metadata } from "next"

import { RemakeEditor } from "@/components/remake/remake-editor"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Spinner } from "@/components/ui/spinner"

export const metadata: Metadata = { title: "Scene Remake" }

async function Editor({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return <RemakeEditor id={id} />
}

export default function RemakeEditorPage({ params }: PageProps<"/remake/[id]">) {
  return (
    <ScrollArea className="min-h-0 flex-1">
      <div className="mx-auto flex w-full max-w-288 flex-col gap-6 px-4 pt-6 pb-16">
        <Suspense fallback={<Spinner />}>
          <Editor params={params} />
        </Suspense>
      </div>
    </ScrollArea>
  )
}

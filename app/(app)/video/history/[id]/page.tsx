import { Suspense } from "react"
import type { Metadata } from "next"
import { notFound } from "next/navigation"

import { VideoDetail } from "@/components/video/video-detail"
import { generations, getGeneration } from "@/lib/generations"

export const metadata: Metadata = { title: "Video" }

export function generateStaticParams() {
  return generations.map((generation) => ({ id: generation.id }))
}

type Params = PageProps<"/video/history/[id]">["params"]

async function Detail({ params }: { params: Params }) {
  const { id } = await params
  const generation = getGeneration(id)

  if (!generation) {
    notFound()
  }

  return <VideoDetail generation={generation} />
}

/**
 * Ids outside `generateStaticParams` are only known at request time, so the
 * param is read inside Suspense and the history feed around it stays static.
 */
export default function VideoDetailPage({
  params,
}: PageProps<"/video/history/[id]">) {
  return (
    <Suspense fallback={null}>
      <Detail params={params} />
    </Suspense>
  )
}

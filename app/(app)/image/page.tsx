import type { Metadata } from "next"

import { ImageStudio } from "@/components/image/image-studio"
import { NotInstalled } from "@/components/not-installed"

export const metadata: Metadata = { title: "Image" }

export default function ImagePage() {
  return (
    <>
      <NotInstalled feature="Image generation" needs="an image model, such as MiniMax H3-Image" />
      <ImageStudio />
    </>
  )
}

import type { Metadata } from "next"

import { ImageStudio } from "@/components/image/image-studio"

export const metadata: Metadata = { title: "Image" }

export default function ImagePage() {
  return <ImageStudio />
}

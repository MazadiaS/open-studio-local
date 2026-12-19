"use client"

import NextError from "next/error"
import { useEffect } from "react"

export default function GlobalError({
  error,
}: {
  error: Error & { digest?: string }
}) {
  useEffect(() => {
    console.error(error)
  }, [error])

  return (
    <html>
      <body>
        {/* The App Router has no status code for errors, so 0 shows a generic message. */}
        <NextError statusCode={0} />
      </body>
    </html>
  )
}

"use client"

import { usePathname } from "next/navigation"

import { InsightsSkeleton } from "@/components/app/insights-skeleton"

/**
 * Shown the instant you tap a tab, while the page's data loads. Without this
 * a tap looked like it did nothing, and tapping again restarted the wait.
 *
 * Insights is picked here rather than in its own loading.tsx because this
 * outer one is what shows while a tab's page is still on its way.
 */
export default function Loading() {
  const pathname = usePathname()
  if (pathname === "/app/insights") return <InsightsSkeleton />

  const block = "animate-pulse rounded-2xl bg-neutral-200/70 dark:bg-neutral-800/70"
  return (
    <div className="flex flex-col gap-7" aria-busy="true" aria-label="Loading">
      <div className={`mt-4 h-24 w-3/4 ${block}`} />
      <div className="flex flex-col gap-4">
        <div className={`h-40 ${block}`} />
        <div className={`h-56 ${block}`} />
        <div className={`h-32 ${block}`} />
      </div>
    </div>
  )
}

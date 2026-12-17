import { COMPOSER_BOTTOM, INSIGHTS_WASH } from "@/lib/app/ui"
import { cn } from "@/lib/utils"

/** Insights' loading screen: same wash, title, suggestions and input, in the same spots (insights-chat.tsx). */
export function InsightsSkeleton() {
  const bar = "animate-pulse rounded-full bg-black/10 dark:bg-white/10"
  return (
    <div aria-busy="true" aria-label="Loading">
      <div aria-hidden className={INSIGHTS_WASH} />
      <div className="relative flex flex-col items-center gap-4 pt-[24svh]">
        {/* Two title lines, 46px each like PAGE_TITLE. */}
        <div className="flex flex-col items-center">
          <div className="flex h-[46px] items-center">
            <div className={cn(bar, "h-9 w-[226px] rounded-xl")} />
          </div>
          <div className="flex h-[46px] items-center">
            <div className={cn(bar, "h-9 w-[258px] rounded-xl")} />
          </div>
        </div>
        <div className="flex h-[22.5px] items-center">
          <div className={cn(bar, "h-3.5 w-[245px]")} />
        </div>
      </div>
      <div className="fixed inset-x-0 z-40 mx-auto w-full max-w-[440px] px-4" style={{ bottom: COMPOSER_BOTTOM }}>
        <div className="mb-3 flex flex-col px-3">
          {["w-[267px]", "w-[203px]"].map((width) => (
            <div key={width} className="flex h-9 items-center gap-2.5">
              <div className={cn(bar, "size-4 shrink-0")} />
              <div className={cn(bar, "h-3", width)} />
              <div className={cn(bar, "ml-auto size-4 shrink-0")} />
            </div>
          ))}
        </div>
        <div className="flex h-[52px] items-center justify-between rounded-2xl bg-white pr-4 pl-4 shadow-[0_2px_10px_rgb(0_0_0/0.06)] dark:bg-neutral-900">
          <div className={cn(bar, "h-3.5 w-40")} />
          <div className={cn(bar, "size-6")} />
        </div>
      </div>
    </div>
  )
}

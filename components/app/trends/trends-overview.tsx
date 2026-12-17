"use client"

import Link from "next/link"
import { ChevronRight } from "lucide-react"

import { Medal } from "@/components/app/medal"
import { CATEGORY_META } from "@/components/app/trends/meta"
import { usePrefs } from "@/components/app/prefs-context"
import { RecapCards } from "@/components/app/recap"
import { RangePicker } from "@/components/app/trends/range-picker"
import { CalorieBars, HabitBars, MoneyPace, MoodDots, SupplementStrip, WeightMini, WorkoutStrip } from "@/components/app/trends/mini-charts"
import { SleepNights } from "@/components/app/trends/sleep-nights"
import { Sparkline } from "@/components/app/trends/sparkline"
import { useToday } from "@/components/app/use-today"
import { useHabits } from "@/components/dashboard/habits-context"
import type { Range } from "@/lib/app/dates"
import { budgetLeft, makeWindow, summarize } from "@/lib/app/metrics"
import { readMedals, type MosaicLogs } from "@/lib/app/mosaic"
import { DEFAULT_SLEEP_GOAL } from "@/lib/app/prefs"
import { TREND_CATEGORIES, type TrendCategory, type TrendData } from "@/lib/app/trend-data"
import type { Completion, Habit } from "@/lib/habits"

type MiniProps = { data: TrendData; today: string; color: string; habits: Habit[]; completions: Completion[] }

/** Which graphic each card shows on the right. */
const MINI: Partial<Record<TrendCategory, (p: MiniProps) => React.ReactNode>> = {
  sleep: ({ data, today }) => <SleepNights sleep={data.sleep} goal={data.prefs.sleepGoalHours ?? DEFAULT_SLEEP_GOAL} today={today} />,
  money: ({ data, today, color }) => <MoneyPace data={data} today={today} prefs={data.prefs} color={color} />,
  nutrition: ({ data, today, color }) => <CalorieBars data={data} today={today} color={color} />,
  weight: ({ data, color }) => <WeightMini weights={data.recentWeights} goal={data.prefs.weightGoal ?? null} color={color} />,
  workout: ({ data, today, color }) => <WorkoutStrip data={data} today={today} color={color} />,
  journal: ({ data, today, color }) => <MoodDots data={data} today={today} color={color} />,
  habits: ({ habits, completions, today, color }) => <HabitBars habits={habits} completions={completions} today={today} color={color} />,
  supplements: ({ data, today, color }) => <SupplementStrip data={data} today={today} color={color} />,
}

export function TrendsOverview({
  data,
  logs,
  workspace,
  range,
}: {
  data: TrendData
  logs: MosaicLogs
  workspace: string
  range: Range
}) {
  const today = useToday()
  const { habits, completions, loaded } = useHabits()
  const { prefs } = usePrefs()
  const categories = TREND_CATEGORIES.filter((c) => !prefs.hiddenSections?.includes(c))
  // Always the last 30 days, whatever range is picked.
  const medals = today && loaded ? readMedals({ logs, habits, completions, prefs, today }) : []

  return (
    <div className="flex flex-col gap-4">
      <RangePicker active={range.id} />
      {today === null ? (
        <div className="min-h-[60svh]" aria-busy="true" />
      ) : (
        categories.map((category) => {
          const meta = CATEGORY_META[category]
          const summary = summarize(category, data, makeWindow(today, range), { habits, completions })
          // With a budget, Money shows what's left this month instead of spent.
          const left = category === "money" ? budgetLeft(data, today) : null
          const s = { ...summary, ...left }
          const medal = medals.find((m) => m.id === category)
          return (
            <Link
              key={category}
              href={`/app/trends/${category}?range=${range.id}`}
              className="flex flex-col gap-3 glass rounded-2xl p-4 transition-transform active:scale-[0.985]"
            >
              <div className="flex items-center gap-3">
                <span
                  className="flex size-8 shrink-0 items-center justify-center rounded-full"
                  style={{ backgroundColor: `${meta.color}1F`, color: meta.color }}
                >
                  <meta.icon className="size-4" strokeWidth={2} />
                </span>
                <span className="flex-1 text-[15px] text-neutral-900 dark:text-neutral-100">{meta.label}</span>
                {medal && medal.tier > 0 && <Medal tier={medal.tier} section={medal.id} size={22} className="-mr-1 shrink-0" />}
                <ChevronRight className="size-4 text-neutral-400 dark:text-neutral-500" />
              </div>
              <div className="flex items-end gap-4">
                <div className="min-w-0 flex-1">
                  <p className="text-2xl font-medium tracking-tight tabular-nums text-neutral-900 dark:text-neutral-100">
                    {s.value}
                  </p>
                  <p className="line-clamp-2 text-xs text-neutral-500 dark:text-neutral-400">{s.sub}</p>
                </div>
                {MINI[category] ? (
                  // A small "did I do it?" graphic answering one question per card.
                  <div className="w-32 shrink-0">{MINI[category]!({ data, today, color: meta.color, habits, completions })}</div>
                ) : (
                  <div className="w-28 shrink-0">
                    {!s.empty && (
                      <Sparkline
                        values={s.series}
                        color={meta.color}
                        // Daily columns on 30D are noisy; weight is already one point per weigh-in.
                        smoothing={range.id === "m" && category !== "weight" ? 7 : 1}
                      />
                    )}
                  </div>
                )}
              </div>
            </Link>
          )
        })
      )}
      {/* The last finished week and month, any day. */}
      {today && <RecapCards today={today} logs={logs} workspace={workspace} />}
    </div>
  )
}

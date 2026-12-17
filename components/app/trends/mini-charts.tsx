"use client"

// Small "did I do the thing?" graphics for the Trends cards. Each answers one
// question at a glance, like the sleep bars: a 5-day strip for habits-type
// things, a target line for weight, a budget gauge for money.

import * as React from "react"

import { keyToDate, shiftKey } from "@/lib/app/dates"
import { monthToDate, usd } from "@/lib/app/metrics"
import { netSpent } from "@/lib/app/money"
import { supplementDue, workoutPlan, type AppPrefs, type WorkoutKind } from "@/lib/app/prefs"
import { getProgram } from "@/lib/app/program"
import type { TrendData } from "@/lib/app/trend-data"
import { isDueOn, type Completion, type Habit } from "@/lib/habits"
import { cn } from "@/lib/utils"

const DAYS = 5

/** The last 5 days, oldest first. */
const lastDays = (today: string) => Array.from({ length: DAYS }, (_, i) => shiftKey(today, i - (DAYS - 1)))
const letter = (key: string) => keyToDate(key).toLocaleDateString("en-US", { weekday: "narrow" })

const legendText = "text-[10px] leading-none text-neutral-500 dark:text-neutral-400"
const emptyCell = "border border-dashed border-neutral-400/70 dark:border-neutral-600"

/** Legend on top, 48px of graphic, day letters under it. Same frame as the sleep bars. */
function Frame({ legend, days, children, label }: { legend?: React.ReactNode; days?: string[]; children: React.ReactNode; label: string }) {
  return (
    <div className="flex w-full flex-col gap-1" aria-label={label}>
      {legend && <span className={cn("flex items-center justify-end gap-1", legendText)}>{legend}</span>}
      <div className="relative h-12">{children}</div>
      {days && (
        <div className="flex justify-between gap-1.5">
          {days.map((d) => (
            <span key={d} className={cn("flex-1 text-center", legendText)}>
              {letter(d)}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

/* --------------------------------------------------------------- Workout */

/**
 * Filled = trained. On the Hybrid program the other days are dashed. On a
 * weekly plan: outlined = planned and not done, gray = rest / nothing planned.
 */
export function WorkoutStrip({ data, today, color }: { data: TrendData; today: string; color: string }) {
  const days = lastDays(today)
  const onProgram = getProgram(data.prefs.trainingProgram) !== null
  // The program has no set weekdays, so a leftover weekly plan doesn't count.
  const plan = onProgram ? null : workoutPlan(data.prefs)
  const trained = new Set([...data.gym, ...data.runs, ...data.cardio].map((r) => r.date))
  return (
    <Frame
      label="Workouts, last 5 days"
      days={days}
    >
      <div className="flex h-full items-end justify-between gap-1.5">
        {days.map((d) => {
          const planned: WorkoutKind[] = plan?.[keyToDate(d).getDay()] ?? []
          const done = trained.has(d)
          return (
            <div key={d} className="flex h-full flex-1 items-end" title={done ? "Trained" : planned.length ? "Planned" : "Rest"}>
              <div
                className={cn("aspect-square w-full rounded-[4px]", !done && !planned.length && (onProgram ? emptyCell : "bg-neutral-200/70 dark:bg-neutral-800"))}
                style={done ? { backgroundColor: color } : planned.length ? { border: `1.5px solid ${color}` } : undefined}
              />
            </div>
          )
        })}
      </div>
    </Frame>
  )
}

/* --------------------------------------------------------------- Journal */

/** One dot per day with an entry, in the journal color. Empty = no entry. */
export function MoodDots({ data, today, color }: { data: TrendData; today: string; color: string }) {
  const days = lastDays(today)
  const moodOn = (d: string) => {
    const entries = data.journal.filter((j) => j.date === d)
    if (!entries.length) return null
    return entries.map((j) => j.mood).find((m) => m && m !== "unknown") ?? "written"
  }
  return (
    <Frame
      label="Moods, last 5 days"
      days={days}
    >
      <div className="flex h-full items-center justify-between gap-1.5">
        {days.map((d) => {
          const mood = moodOn(d)
          return (
            <div key={d} className="flex flex-1 justify-center" title={mood ?? "No entry"}>
              <span
                className={cn("size-5 rounded-full", !mood && emptyCell)}
                style={mood ? { backgroundColor: color } : undefined}
              />
            </div>
          )
        })}
      </div>
    </Frame>
  )
}

/* ---------------------------------------------------------------- Habits */

/** Bar height = share of that day's habits done. Full bar = all of them. */
export function HabitBars({ habits, completions, today, color }: { habits: Habit[]; completions: Completion[]; today: string; color: string }) {
  const days = lastDays(today)
  const done = new Set(completions.map((c) => `${c.habitId}|${c.date}`))
  return (
    <Frame label="Habits done, last 5 days" days={days}>
      <div className="flex h-full items-end justify-between gap-1.5">
        {days.map((d) => {
          const due = habits.filter((h) => isDueOn(h, d))
          const pct = due.length ? due.filter((h) => done.has(`${h.id}|${d}`)).length / due.length : null
          return (
            <div key={d} className="relative flex h-full flex-1 items-end" title={pct == null ? "Nothing due" : `${Math.round(pct * 100)}%`}>
              {/* Track, so an empty day still reads as a day. */}
              <div className="absolute inset-0 rounded-[3px] bg-neutral-200/70 dark:bg-neutral-800" />
              {pct != null && pct > 0 && (
                <div className="relative w-full rounded-[3px]" style={{ height: `${pct * 100}%`, backgroundColor: color }} />
              )}
            </div>
          )
        })}
      </div>
    </Frame>
  )
}

/* ----------------------------------------------------------- Supplements */

/** Full = took everything scheduled that day, half = some, empty = none. */
export function SupplementStrip({ data, today, color }: { data: TrendData; today: string; color: string }) {
  const days = lastDays(today)
  return (
    <Frame
      label="Supplements, last 5 days"
      days={days}
    >
      <div className="flex h-full items-end justify-between gap-1.5">
        {days.map((d) => {
          const due = data.stack.filter((s) => supplementDue(data.prefs, s.id, d))
          const taken = new Set(data.supplements.filter((s) => s.date === d).map((s) => s.name))
          const got = due.filter((s) => taken.has(s.name)).length
          const share = due.length ? got / due.length : taken.size ? 1 : 0
          return (
            <div key={d} className="flex h-full flex-1 items-end" title={due.length ? `${got} of ${due.length}` : "Nothing scheduled"}>
              <div
                className={cn("aspect-square w-full overflow-hidden rounded-[4px]", share === 0 && emptyCell)}
                style={
                  share >= 1
                    ? { backgroundColor: color }
                    : share > 0
                      ? { background: `linear-gradient(to top, ${color} 50%, transparent 50%)`, border: `1.5px solid ${color}` }
                      : undefined
                }
              />
            </div>
          )
        })}
      </div>
    </Frame>
  )
}

/* ------------------------------------------------------------- Nutrition */

/** Calories per day against a dashed line at your goal. Solid = reached it, faded = under, dashed = nothing logged. */
export function CalorieBars({ data, today, color }: { data: TrendData; today: string; color: string }) {
  const goal = data.goals.calories
  const days = lastDays(today).map((date) => {
    const rows = data.nutrition.filter((n) => n.date === date)
    return { date, calories: rows.length ? rows.reduce((s, n) => s + (n.calories ?? 0), 0) : null }
  })
  // Headroom above the goal, so a day that went over is easy to see.
  const top = Math.max(goal * 1.2, ...days.map((d) => d.calories ?? 0), 1)
  const pct = (v: number) => `${(v / top) * 100}%`
  return (
    <Frame label={`Calories, last 5 days against a ${goal.toLocaleString()} goal`} days={days.map((d) => d.date)}>
      <div className="flex h-full items-end justify-between gap-1.5">
        {days.map((d) => (
          <div key={d.date} className="flex h-full flex-1 items-end" title={d.calories == null ? "Not logged" : `${Math.round(d.calories).toLocaleString()} cal`}>
            {d.calories == null ? (
              <div className={cn("h-1.5 w-full rounded-[3px]", emptyCell)} />
            ) : (
              <div className={cn("w-full rounded-[3px]", d.calories < goal && "opacity-45")} style={{ height: pct(d.calories), backgroundColor: color }} />
            )}
          </div>
        ))}
      </div>
      {/* Over the bars, so the goal still shows on days that passed it. */}
      {goal > 0 && <div className="absolute inset-x-0 border-t border-dashed border-neutral-500 dark:border-neutral-300" style={{ bottom: pct(goal) }} />}
    </Frame>
  )
}

/* ---------------------------------------------------------------- Weight */

/** Last 5 weigh-ins joined by a line, with a dashed line at your goal. */
export function WeightMini({ weights, goal, color }: { weights: TrendData["recentWeights"]; goal: number | null; color: string }) {
  if (weights.length === 0) return <Frame label="No weigh-ins yet">{null}</Frame>
  const values = weights.map((w) => w.weight)
  const lo = Math.min(...values, goal ?? Infinity)
  const hi = Math.max(...values, goal ?? -Infinity)
  const pad = Math.max(0.5, (hi - lo) * 0.15)
  const y = (v: number) => 4 + (1 - (v - (lo - pad)) / (hi - lo + 2 * pad)) * 40 // 4..44 of 48
  const x = (i: number) => (weights.length === 1 ? 50 : (i / (weights.length - 1)) * 92 + 4) // % of width
  const unit = weights[weights.length - 1].unit === "kg" ? "kg" : "lb"
  return (
    <Frame
      label={`Last ${weights.length} weigh-ins${goal ? `, goal ${goal}` : ""}`}
      days={undefined}
    >
      <svg viewBox="0 0 100 48" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
        {goal != null && (
          <line x1="0" x2="100" y1={y(goal)} y2={y(goal)} strokeDasharray="3 3" vectorEffect="non-scaling-stroke" className="stroke-neutral-400 dark:stroke-neutral-500" strokeWidth={1} />
        )}
        <polyline
          points={weights.map((w, i) => `${x(i)},${y(w.weight)}`).join(" ")}
          fill="none"
          stroke={color}
          strokeWidth={2}
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      {/* Dots as HTML so they stay round when the svg stretches. */}
      {weights.map((w, i) => (
        <span
          key={w.id}
          title={`${w.weight} ${unit}`}
          className="absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full"
          style={{ left: `${x(i)}%`, top: `${(y(w.weight) / 48) * 100}%`, backgroundColor: color }}
        />
      ))}
    </Frame>
  )
}

/* ----------------------------------------------------------------- Money */

const GAUGE_R = 46
const GAUGE_ARC = `M ${64 - GAUGE_R} 54 A ${GAUGE_R} ${GAUGE_R} 0 0 1 ${64 + GAUGE_R} 54`

/**
 * This month's budget as a half circle that fills with what you've spent. The
 * mark is where you'd be if you spent evenly through the month. Red = over.
 * No budget: how much of what you made this month is spent, and no mark.
 */
export function MoneyPace({ data, today, prefs, color }: { data: TrendData; today: string; prefs: AppPrefs; color: string }) {
  const month = monthToDate(data, today)
  const spent = netSpent(month)
  const budget = prefs.moneyBudget ?? null

  const made = month.filter((t) => t.transaction_type === "income").reduce((s, t) => s + t.amount, 0)
  const whole = budget || made
  // Nothing to measure against yet: the half circle stays empty.
  const used = whole > 0 ? Math.max(0, spent / whole) : 0
  const date = keyToDate(today)
  const elapsed = date.getDate() / new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()
  const angle = Math.PI * (1 - elapsed)
  const at = (r: number) => ({ x: 64 + r * Math.cos(angle), y: 54 - r * Math.sin(angle) })
  const [from, to] = [at(GAUGE_R - 9), at(GAUGE_R + 8)]
  const percent = Math.round(used * 100)
  return (
    <svg viewBox="0 0 128 62" className="block w-full overflow-visible" role="img" aria-label={whole > 0 ? `${percent}% of ${budget ? `this month's ${usd.format(budget)} budget` : `the ${usd.format(made)} made this month`} spent` : "No income or budget this month"}>
      <path d={GAUGE_ARC} fill="none" strokeWidth={10} strokeLinecap="round" className="stroke-neutral-200 dark:stroke-neutral-800" />
      {used > 0 && (
        <path
          d={GAUGE_ARC}
          fill="none"
          strokeWidth={10}
          strokeLinecap="round"
          stroke={used > 1 ? "#E5534B" : color}
          pathLength={100}
          strokeDasharray={`${Math.min(1, used) * 100} 200`}
        />
      )}
      {budget ? (
        <line x1={from.x} y1={from.y} x2={to.x} y2={to.y} strokeWidth={2} strokeLinecap="round" className="stroke-neutral-900 dark:stroke-neutral-100" />
      ) : null}
      <text x={64} y={54} textAnchor="middle" className="fill-neutral-500 text-[13px] tabular-nums dark:fill-neutral-400">
        {whole > 0 ? `${percent}%` : ""}
      </text>
    </svg>
  )
}

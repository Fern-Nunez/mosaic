"use client"

import * as React from "react"
import Link from "next/link"
import {
  BookOpen,
  Check,
  Dumbbell,
  Flame,
  Footprints,
  Scale,
  Utensils,
  Wallet,
  type LucideIcon,
} from "lucide-react"

import { celebrate } from "@/components/app/celebration"
import { MosaicCard, type MosaicData } from "@/components/app/mosaic-card"
import { usePrefs } from "@/components/app/prefs-context"
import { RecapCards } from "@/components/app/recap"
import { CaloriesRadial, WeightLine } from "@/components/app/today-charts"
import { useHabits } from "@/components/dashboard/habits-context"
import { OPEN_LOGGER_EVENT } from "@/components/app/quick-actions"
import { type SectionId } from "@/lib/app/prefs"
import { getProgram, slotLabel, type Program } from "@/lib/app/program"
import { doneToday, nextSlot, type SlotLog } from "@/lib/app/slots"
import { isMoneyIn, TX_LABEL } from "@/lib/app/money"
import { CARDIO, type CardioActivity } from "@/lib/app/workouts"
import {
  allDoneStreak,
  completedOn,
  dateKey,
  isDueOn,
  scheduleLabel,
  type Completion,
  type Habit,
} from "@/lib/habits"
import type {
  GymRow,
  JournalRow,
  NutritionRow,
  RunRow,
  SleepRow,
  TransactionRow,
  WeightRow,
} from "@/lib/types"
import { cn } from "@/lib/utils"

export type TodayData = {
  nutrition: Pick<NutritionRow, "id" | "date" | "meal_type" | "food_name" | "calories" | "protein" | "carbs" | "fat" | "fiber" | "sugar">[]
  transactions: Pick<TransactionRow, "id" | "date" | "amount" | "transaction_type" | "description" | "category">[]
  gym: Pick<GymRow, "id" | "date" | "exercise" | "sets" | "reps" | "weight" | "unit">[]
  runs: RunRow[]
  cardio: { id: string; date: string; activity: CardioActivity; distance: number | null; distance_unit: string | null; duration_seconds: number | null }[]
  sleep: Pick<SleepRow, "id" | "date" | "score" | "hours">[]
  journal: Pick<JournalRow, "id" | "date" | "title" | "mood">[]
  /** Up to 7 most recent weigh-ins, oldest first. */
  weights: Pick<WeightRow, "id" | "date" | "weight" | "unit">[]
  goals: { calories: number; protein: number; carbs: number; fat: number; fiber: number; sugar: number }
  /** Latest slot-program logs, newest first. */
  slotLogs: (SlotLog & { program: string })[]
  /** The monthly picture. */
  mosaic: MosaicData
}

// One color per category, used the same way everywhere.
const COLORS = {
  money: "#2FA36B",
  nutrition: "#F2B33D",
  gym: "#4F7CF0",
  sleep: "#8B6CF0",
  weight: "#22B3A6",
  journal: "#EE6C4D",
} as const

// Each card opens its full page under Trends.
// "from=today" makes the page's back link say "Back to Today".
const LINKS = {
  money: "/app/trends/money?from=today",
  nutrition: "/app/trends/nutrition?from=today",
  gym: "/app/trends/workout?from=today",
  sleep: "/app/trends/sleep?from=today",
  weight: "/app/trends/weight?from=today",
  journal: "/app/trends/journal?from=today",
  habits: "/app/trends/habits?from=today",
}

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" })

// The phone's own "today" (the server may be in another time zone).
// Re-checked every minute so it rolls over at midnight.
function subscribe(callback: () => void) {
  const id = window.setInterval(callback, 60_000)
  return () => window.clearInterval(id)
}
const getToday = () => dateKey(new Date())
const getServerToday = () => null

function Card({
  className,
  children,
}: {
  className?: string
  children: React.ReactNode
}) {
  return <section className={cn("glass rounded-2xl", className)}>{children}</section>
}

function SectionTitle({ title, right }: { title: string; right?: string }) {
  return (
    <div className="flex items-baseline justify-between px-4 pt-4 pb-2">
      <h2 className="text-[15px] text-neutral-900 dark:text-neutral-100">{title}</h2>
      {right && <span className="text-sm tabular-nums text-neutral-500 dark:text-neutral-400">{right}</span>}
    </div>
  )
}

function IconChip({ icon: Icon, color }: { icon: LucideIcon; color: string }) {
  return (
    <span
      className="flex size-8 shrink-0 items-center justify-center rounded-full"
      style={{ backgroundColor: `${color}1F`, color }}
    >
      <Icon className="size-4" strokeWidth={2} />
    </span>
  )
}

/* ---------------------------------------------------------------- Habits */

/** Every habit due today is checked off. */
function allHabitsDone(habits: Habit[], completions: Completion[], today: string) {
  const due = habits.filter((h) => isDueOn(h, today))
  const done = completedOn(completions, today)
  return due.length > 0 && due.every((h) => done.has(h.id))
}

function HabitsCard({ today, onFinish, onUndo }: { today: string; onFinish: () => void; onUndo: () => void }) {
  const { habits: allHabits, completions, toggleToday, loadError } = useHabits()
  // Only what's due today (repeating tasks can be set to certain weekdays).
  const habits = allHabits.filter((h) => isDueOn(h, today))
  const done = new Set([...completedOn(completions, today)].filter((id) => habits.some((h) => h.id === id)))
  const streak = allDoneStreak(allHabits, completions, today)
  // Tapping the streak brings the list back (to fix a mis-tap, say).
  const [showList, setShowList] = React.useState(false)

  return (
    <Card>
      <SectionTitle
        title="Daily Habits"
        right={habits.length ? `${done.size}/${habits.length}` : undefined}
      />
      {loadError ? (
        <p className="px-4 pb-4 text-sm text-neutral-500 dark:text-neutral-400">Couldn&apos;t load habits.</p>
      ) : habits.length > 0 && done.size === habits.length && !showList ? (
        // All done for today: the list steps aside for the streak.
        <button
          type="button"
          onClick={() => setShowList(true)}
          aria-label={`${streak} day streak. Show habits`}
          className="flex w-full cursor-pointer items-center justify-center gap-2 animate-in fade-in-0 zoom-in-75 duration-700"
          style={{ color: "#F28C38", paddingTop: 16, paddingBottom: 40 }}
        >
          <Flame className="size-9" style={{ fill: "rgb(242 140 56 / 0.3)" }} strokeWidth={1.75} />
          <span className="text-[40px] leading-none font-medium tabular-nums">{streak}</span>
        </button>
      ) : habits.length === 0 ? (
        <p className="px-4 pb-4 text-sm text-neutral-500 dark:text-neutral-400">
          {allHabits.length ? "Nothing due today." : "No habits yet. Add a repeating task with + → Task."}
        </p>
      ) : (
        <ul className="pb-2">
          {habits.map((habit) => {
            const isDone = done.has(habit.id)
            return (
              // A faint inset line between habits, like the Entries list.
              <li key={habit.id} className="mx-4 border-t border-black/[0.07] first:border-t-0 dark:border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => {
                    // Checking off the last one left for today: celebrate.
                    if (isDone) onUndo()
                    if (!isDone && done.size === habits.length - 1) {
                      celebrate()
                      setShowList(false)
                      onFinish()
                    }
                    toggleToday(habit.id)
                  }}
                  aria-pressed={isDone}
                  className="-mx-4 flex min-h-12 w-[calc(100%+2rem)] cursor-pointer items-center gap-3 px-4 text-left active:bg-neutral-50 dark:active:bg-neutral-800"
                >
                  <span
                    className={cn(
                      "flex size-5 shrink-0 items-center justify-center rounded-full border-[1.5px] transition-colors",
                      isDone ? "border-[#2FA36B] bg-[#2FA36B] text-white" : "border-neutral-400 dark:border-neutral-600"
                    )}
                  >
                    {isDone && <Check className="size-3" strokeWidth={3} />}
                  </span>
                  <span
                    className={cn(
                      "flex-1 text-[15px] transition-colors",
                      isDone ? "text-[#1F8A57] dark:text-[#5FD39A]" : "text-neutral-900 dark:text-neutral-100"
                    )}
                  >
                    {habit.name}
                  </span>
                  {habit.days && habit.days.length > 0 && habit.days.length < 7 && (
                    <span className="text-xs text-neutral-400 dark:text-neutral-500">{scheduleLabel(habit.days)}</span>
                  )}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )
}

/* -------------------------------------------------------------- Up next */

function UpNextCard({ program, logs, today }: { program: Program; logs: SlotLog[]; today: string }) {
  const next = nextSlot(program, logs)
  const done = doneToday(program, logs, today)
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new CustomEvent(OPEN_LOGGER_EVENT, { detail: "workout" }))}
      className="glass flex w-full cursor-pointer items-center gap-3 rounded-2xl p-4 text-left transition-transform active:scale-[0.985]"
    >
      <IconChip icon={done ? Check : Dumbbell} color={COLORS.gym} />
      <span className="flex min-w-0 flex-1 flex-col">
        {/* Just the slot. The small line only appears once today's is done. */}
        {done && (
          <span className="text-sm text-neutral-500 dark:text-neutral-400">{slotLabel(done)} done · next time</span>
        )}
        <span className="truncate text-[17px] font-medium text-neutral-900 dark:text-neutral-100">{slotLabel(next)}</span>
      </span>
      {!done && <span className="chip shrink-0 rounded-full px-3 py-1.5 text-sm">Start</span>}
    </button>
  )
}

/* ------------------------------------------------------------------ Page */

export function TodayOverview({ data }: { data: TodayData }) {
  const today = React.useSyncExternalStore(subscribe, getToday, getServerToday)
  const { prefs } = usePrefs()
  const { habits, completions } = useHabits()
  // Once the day's habits are all done, their card moves down above
  // "Logged today". Finishing them here waits for the celebration first
  // ("waiting"), then the card fades and shrinks away up top and grows
  // back in at the bottom. Already done on load, it just starts down there.
  const [habitsSettled, setHabitsSettled] = React.useState<boolean | null>(null)
  const finishTimer = React.useRef<number | undefined>(undefined)
  const habitsTop = React.useRef<HTMLDivElement>(null)
  const justMoved = React.useRef(false)
  React.useEffect(() => () => window.clearTimeout(finishTimer.current), [])
  function onHabitsFinish() {
    setHabitsSettled(false)
    window.clearTimeout(finishTimer.current)
    finishTimer.current = window.setTimeout(() => {
      const el = habitsTop.current
      const move = () => {
        justMoved.current = true
        setHabitsSettled(true)
      }
      if (!el) return move()
      el.animate(
        [
          { opacity: 1, transform: "scale(1)" },
          { opacity: 0, transform: "scale(0.85)" },
        ],
        { duration: 500, easing: "ease-in", fill: "forwards" }
      ).finished.then(move, move)
    }, 3600)
  }
  // Unchecking one calls off a move that hasn't happened yet.
  function onHabitsUndo() {
    window.clearTimeout(finishTimer.current)
    setHabitsSettled(null)
  }
  // The card arriving at the bottom: the same fade and shrink, in reverse.
  const growIn = React.useCallback((el: HTMLDivElement | null) => {
    if (!el || !justMoved.current) return
    justMoved.current = false
    el.animate(
      [
        { opacity: 0, transform: "scale(0.85)" },
        { opacity: 1, transform: "scale(1)" },
      ],
      { duration: 500, easing: "ease-out" }
    )
  }, [])
  const on = (id: SectionId) => !prefs.hiddenSections?.includes(id)
  const program = getProgram(prefs.trainingProgram)

  // Before the phone's date is known, hold the space so nothing jumps.
  if (today === null) {
    return <div className="min-h-[60svh]" aria-busy="true" />
  }

  const isToday = (row: { date: string }) => row.date === today

  const meals = data.nutrition.filter(isToday)
  const calories = meals.reduce((sum, m) => sum + (m.calories ?? 0), 0)
  const protein = Math.round(meals.reduce((sum, m) => sum + (m.protein ?? 0), 0))
  const gramsOf = (key: "carbs" | "fat" | "fiber" | "sugar") => Math.round(meals.reduce((sum, m) => sum + Number(m[key] ?? 0), 0))

  const money = data.transactions.filter(isToday)

  const lifts = data.gym.filter(isToday)
  const exercises = [...new Set(lifts.map((l) => l.exercise))]
  const runs = data.runs.filter(isToday)
  const cardio = data.cardio.filter(isToday)

  const journal = data.journal.filter(isToday)
  const weight = data.weights[data.weights.length - 1] ?? null
  const weightUnit = weight?.unit === "kg" ? "kg" : "lb"
  const weighedToday = weight?.date === today

  // Everything logged today, in one list.
  type Entry = { key: string; icon: LucideIcon; color: string; title: string; detail: string; href: string }
  const SECTION_OF: Record<string, SectionId> = { n: "nutrition", t: "money", g: "workout", r: "workout", c: "workout", j: "journal", w: "weight" }
  const allEntries: Entry[] = [
    ...meals.map((m) => ({
      key: `n-${m.id}`,
      icon: Utensils,
      color: COLORS.nutrition,
      title: m.food_name,
      detail: m.calories != null ? `${Math.round(m.calories)} cal` : (m.meal_type ?? ""),
      href: LINKS.nutrition,
    })),
    ...money.map((t) => ({
      key: `t-${t.id}`,
      icon: Wallet,
      color: COLORS.money,
      title: t.description || t.category || TX_LABEL[t.transaction_type],
      detail: `${isMoneyIn(t) ? "+" : "−"}${usd.format(Number(t.amount))}`,
      href: LINKS.money,
    })),
    ...exercises.map((name) => {
      const sets = lifts.filter((l) => l.exercise === name)
      const top = Math.max(...sets.map((s) => s.weight ?? 0))
      const unit = sets.find((s) => s.unit === "kg") ? "kg" : "lb"
      return {
        key: `g-${name}`,
        icon: Dumbbell,
        color: COLORS.gym,
        title: name,
        detail: `${sets.length} set${sets.length === 1 ? "" : "s"}${top > 0 ? ` · ${top} ${unit}` : ""}`,
        href: LINKS.gym,
      }
    }),
    ...runs.map((r) => ({
      key: `r-${r.id}`,
      icon: Footprints,
      color: COLORS.gym,
      title: "Run",
      detail: `${Number(r.distance_miles).toFixed(1)} mi`,
      href: LINKS.gym,
    })),
    ...cardio.map((c) => ({
      key: `c-${c.id}`,
      icon: CARDIO[c.activity].icon,
      color: COLORS.gym,
      title: CARDIO[c.activity].noun,
      detail: [
        c.distance != null ? `${Number(c.distance)} ${c.distance_unit ?? ""}`.trim() : null,
        c.duration_seconds ? `${Math.round(c.duration_seconds / 60)} min` : null,
      ]
        .filter(Boolean)
        .join(" · "),
      href: LINKS.gym,
    })),
    ...journal.map((j) => ({
      key: `j-${j.id}`,
      icon: BookOpen,
      color: COLORS.journal,
      title: j.title || "Journal entry",
      detail: j.mood && j.mood !== "unknown" ? j.mood[0].toUpperCase() + j.mood.slice(1) : "",
      href: LINKS.journal,
    })),
    ...(weighedToday && weight?.weight != null
      ? [
          {
            key: `w-${weight.id}`,
            icon: Scale,
            color: COLORS.weight,
            title: "Weigh-in",
            detail: `${weight.weight} ${weight.unit === "kg" ? "kg" : "lb"}`,
            href: LINKS.weight,
          },
        ]
      : []),
  ]

  const entries = allEntries.filter((e) => on(SECTION_OF[e.key.split("-")[0]]))
  const habitsLow = allHabitsDone(habits, completions, today) && habitsSettled !== false

  return (
    <div className="flex flex-col gap-4">
      {on("workout") && program && (
        <UpNextCard program={program} logs={data.slotLogs.filter((l) => l.program === program.id)} today={today} />
      )}

      <RecapCards today={today} logs={data.mosaic.logs} workspace={data.mosaic.workspace} freshOnly />

      {on("habits") && !habitsLow && (
        <div ref={habitsTop}>
          <HabitsCard today={today} onFinish={onHabitsFinish} onUndo={onHabitsUndo} />
        </div>
      )}

      <MosaicCard data={data.mosaic} today={today} />

      {on("nutrition") && (
      <CaloriesRadial
        href={LINKS.nutrition}
        calories={calories}
        goal={data.goals.calories}
        protein={protein}
        proteinGoal={data.goals.protein}
        macros={[
          { label: "Carbs", grams: gramsOf("carbs"), goal: data.goals.carbs, color: "#3FA2E8" },
          { label: "Fat", grams: gramsOf("fat"), goal: data.goals.fat, color: "#B068E0" },
          { label: "Fiber", grams: gramsOf("fiber"), goal: data.goals.fiber, color: "#5DB548" },
          { label: "Sugar", grams: gramsOf("sugar"), goal: data.goals.sugar, color: "#E2609A" },
        ]}
      />
      )}


      {on("weight") && (
      <WeightLine
        href={LINKS.weight}
        unit={weightUnit}
        points={data.weights
          .filter((w) => w.weight != null)
          .map((w) => ({ date: w.date, weight: Number(w.weight) }))}
      />
      )}

      {on("habits") && habitsLow && (
        <div ref={growIn}>
          <HabitsCard today={today} onFinish={onHabitsFinish} onUndo={onHabitsUndo} />
        </div>
      )}

      <Card>
        <SectionTitle title="Logged today" right={entries.length ? String(entries.length) : undefined} />
        {entries.length === 0 ? (
          <p className="px-4 pb-4 text-sm text-neutral-500 dark:text-neutral-400">
            Nothing logged yet today. Tap + to start.
          </p>
        ) : (
          <ul className="pb-2">
            {entries.map((entry) => (
              <li key={entry.key} className="mx-4 border-t border-black/[0.07] dark:border-white/[0.08] first:border-t-0">
                <Link
                  href={entry.href}
                  className="-mx-4 flex min-h-12 items-center gap-3 px-4 py-2 active:bg-neutral-50 dark:active:bg-neutral-800"
                >
                  <IconChip icon={entry.icon} color={entry.color} />
                  <span className="min-w-0 flex-1 truncate text-[15px] text-neutral-900 dark:text-neutral-100">
                    {entry.title}
                  </span>
                  <span className="shrink-0 text-sm tabular-nums text-neutral-500 dark:text-neutral-400">
                    {entry.detail}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}

// The monthly picture on Today. Each section (except Money) owns the parts
// of the picture in its color, and logging that section uncovers them.
// Pure functions; the pictures themselves come from scripts/mosaic-art.mjs.

import { dateKey, shiftKey } from "@/lib/app/dates"
import { isSectionOn, supplementDue, weeklyWorkoutGoal, type AppPrefs, type SectionId } from "@/lib/app/prefs"
import { getProgram } from "@/lib/app/program"
import { isDueOn, type Completion, type Habit } from "@/lib/habits"

export const MOSAIC_W = 36
export const MOSAIC_H = 42

/** In the order the pictures number them. */
export const MOSAIC_SECTIONS = ["nutrition", "workout", "weight", "sleep", "journal", "habits", "supplements"] as const
export type MosaicSection = (typeof MOSAIC_SECTIONS)[number]

export type MosaicArt = {
  name: string
  /** [index into MOSAIC_SECTIONS, color] */
  palette: [number, string][]
  /** One character per pixel, row by row: its place in the palette. */
  cells: string
}

/** The first month with a picture. */
export const FIRST_MOSAIC_MONTH = "2026-12"

export const monthOf = (day: string) => day.slice(0, 7)

export function nextMonth(month: string) {
  const [y, m] = month.split("-").map(Number)
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`
}

/** "December" */
export const monthName = (month: string) => new Date(`${month}-15T12:00:00`).toLocaleDateString("en-US", { month: "long" })

/** Which picture a month gets: one after the other, then from the start again. */
export function artIndex(month: string, count: number) {
  const n = (key: string) => Number(key.slice(0, 4)) * 12 + Number(key.slice(5, 7))
  return (((n(month) - n(FIRST_MOSAIC_MONTH)) % count) + count) % count
}

/** The days each section was logged. Habits come from their own context. */
export type MosaicLogs = {
  nutrition: string[]
  /** Any lift, run, ride, swim, walk or hike, or a finished program slot. */
  workout: string[]
  weight: string[]
  sleep: string[]
  journal: string[]
  supplements: { name: string; date: string }[]
  /** Active supplements. */
  stack: { id: string; name: string; created_at?: string | null }[]
}

export type MosaicInput = {
  logs: MosaicLogs
  habits: Habit[]
  completions: Completion[]
  prefs: AppPrefs
  today: string
}

/** Was this section switched off in Settings on that day? */
function isOff(prefs: AppPrefs, id: SectionId, day: string) {
  const periods = prefs.sectionOffDays?.[id] ?? []
  const hidden = !isSectionOn(prefs, id)
  // Switched off before these dates were kept: off the whole time.
  if (hidden && !periods.some((p) => p.to === null)) return true
  return periods.some((p) => p.from <= day && (p.to === null || day < p.to))
}

/** What to save along with hiddenSections when a section is switched. */
export function switchSection(prefs: AppPrefs, id: SectionId, on: boolean, today: string): AppPrefs["sectionOffDays"] {
  const periods = prefs.sectionOffDays?.[id] ?? []
  const open = periods.find((p) => p.to === null)
  let next = periods
  if (!on) next = open ? periods : [...periods, { from: today, to: null }]
  else if (open) next = periods.map((p) => (p === open ? { ...p, to: today } : p))
  else if (!isSectionOn(prefs, id)) next = [...periods, { from: "", to: today }]
  // Off and back on the same day never happened.
  return { ...prefs.sectionOffDays, [id]: next.filter((p) => p.from !== p.to) }
}

/** Weeks of a month: 1–7, 8–14, 15–21, and 22 to the end. */
const weekOf = (d: number) => Math.min(3, Math.floor((d - 1) / 7))

/** Workouts that fill a week: your plan or weekly goal, else the program's training days, else 3. */
function weeklyWorkouts(prefs: AppPrefs) {
  const program = getProgram(prefs.trainingProgram)
  if (program) return Math.round((7 * program.slots.filter((s) => s.kind !== "rest").length) / program.slots.length)
  return weeklyWorkoutGoal(prefs) ?? 3
}

const madeOn = (iso: string | null | undefined) => (iso ? dateKey(new Date(iso)) : "")

/**
 * How much of a day each section did, 0 to 1. null = nothing to do yet (no
 * habits made by then, say). Workouts and weigh-ins go by the week instead.
 */
function dayRules({ logs, habits, completions, prefs, today }: MosaicInput) {
  const any = (dates: string[]) => {
    const set = new Set(dates)
    return (d: string) => (set.has(d) ? 1 : 0)
  }
  const done = new Set(completions.map((c) => `${c.habitId}|${c.date}`))
  const taken = new Set(logs.supplements.map((s) => `${s.name}|${s.date}`))
  const tookAny = any(logs.supplements.map((s) => s.date))
  // The part of a day's list that's finished. Nothing due = a free day.
  const part = (due: number, got: number, d: string) => (due ? got / due : d <= today ? 1 : 0)

  const rules: Record<Exclude<MosaicSection, "weight" | "workout">, (d: string) => number | null> = {
    nutrition: any(logs.nutrition),
    sleep: any(logs.sleep),
    journal: any(logs.journal),
    habits: (d) => {
      // One added on the 10th doesn't leave holes on the 1st to the 9th.
      const mine = habits.filter((h) => madeOn(h.createdAt) <= d)
      if (!mine.length) return null
      const due = mine.filter((h) => isDueOn(h, d))
      return part(due.length, due.filter((h) => done.has(`${h.id}|${d}`)).length, d)
    },
    supplements: (d) => {
      const mine = logs.stack.filter((s) => madeOn(s.created_at) <= d)
      if (!mine.length) return tookAny(d) || null
      const due = mine.filter((s) => supplementDue(prefs, s.id, d))
      return part(due.length, due.filter((s) => taken.has(`${s.name}|${d}`)).length, d)
    },
  }
  return rules
}

/**
 * How much of each day's pixels every section has earned, 0 to 1.
 * null = it doesn't count that day (switched off, or nothing set up yet).
 */
function shares(month: string, input: MosaicInput) {
  const { logs, prefs } = input
  const length = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate()
  const days = Array.from({ length }, (_, i) => shiftKey(`${month}-01`, i))

  // Weigh-ins and workouts go by the week, so rest days aren't holes.
  const need = weeklyWorkouts(prefs)
  const weeks = [0, 1, 2, 3].map((w) => {
    const inWeek = days.filter((_, i) => weekOf(i + 1) === w)
    const count = (dates: string[]) => new Set(dates.filter((d) => inWeek.includes(d))).size
    const goal = Math.max(1, Math.round((need * inWeek.length) / 7))
    return { start: inWeek[0], goal, workouts: Math.min(goal, count(logs.workout)), weighed: count(logs.weight) > 0 }
  })

  const rules: Record<MosaicSection, (d: string, i: number) => number | null> = {
    ...dayRules(input),
    weight: (_, i) => (weeks[weekOf(i + 1)].weighed ? 1 : 0),
    workout: (_, i) => weeks[weekOf(i + 1)].workouts / weeks[weekOf(i + 1)].goal,
  }
  const table = MOSAIC_SECTIONS.map((id) => days.map((d, i) => (isOff(prefs, id, d) ? null : rules[id](d, i))))
  return { days, weeks, table }
}

/** Same scattered order every time for the same picture. */
function shuffled(list: number[], seed: string) {
  let s = 7
  for (const c of seed) s = (s * 31 + c.charCodeAt(0)) % 2147483647
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) {
    s = (s * 16807) % 2147483647
    const j = s % (i + 1)
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/** Each pixel's color, in order. */
export function artColors(art: MosaicArt) {
  return Array.from(art.cells, (c) => art.palette[paletteIndex(c)][1])
}
const paletteIndex = (c: string) => {
  const i = c.charCodeAt(0) - 35
  return i > 57 ? i - 1 : i // "\" is skipped (scripts/mosaic-art.mjs)
}

export type SectionProgress = { id: MosaicSection; done: number; total: number; unit: "day" | "week" | "workout" }

/** Which pixels are uncovered, and how each section is doing. */
export function readMosaic(art: MosaicArt, month: string, input: MosaicInput) {
  const { days, weeks, table } = shares(month, input)
  const { today } = input

  // Pixels of a section that's off are shared by the ones still on.
  const shared = days.map((d, i) => {
    if (d > today) return 0
    const on = table.map((row) => row[i]).filter((v) => v !== null)
    return on.length ? on.reduce((a, b) => a + b, 0) / on.length : 0
  })

  const on = new Array<boolean>(art.cells.length).fill(false)
  const owned: number[][] = MOSAIC_SECTIONS.map(() => [])
  Array.from(art.cells).forEach((c, i) => owned[art.palette[paletteIndex(c)][0]].push(i))
  owned.forEach((pixels, k) => {
    shuffled(pixels, art.name + k).forEach((pixel, rank) => {
      // Split evenly over the month; "at" is how far into its day a pixel is.
      const spot = (rank * days.length) / pixels.length
      const day = Math.floor(spot)
      on[pixel] = spot - day < (table[k][day] ?? shared[day]) - 1e-9
    })
  })

  const sections: SectionProgress[] = []
  MOSAIC_SECTIONS.forEach((id, k) => {
    const counted = days.flatMap((d, i) => (d <= today && table[k][i] !== null ? [i] : []))
    if (!counted.length) return
    if (id === "weight" || id === "workout") {
      const mine = weeks.filter((w, n) => counted.some((i) => weekOf(i + 1) === n))
      if (id === "weight") sections.push({ id, unit: "week", done: mine.filter((w) => w.weighed).length, total: mine.length })
      else sections.push({ id, unit: "workout", done: mine.reduce((s, w) => s + w.workouts, 0), total: mine.reduce((s, w) => s + w.goal, 0) })
    } else {
      sections.push({ id, unit: "day", done: counted.filter((i) => table[k][i]! >= 1).length, total: counted.length })
    }
  })

  const count = on.filter(Boolean).length
  // Rounded down, so 100% really is every pixel.
  return { on, percent: Math.floor((count / on.length) * 100), sections }
}

/** Each section's days, as dayRules, with weigh-ins and workouts on the day they happened. null = off. */
export function dayTable(days: string[], input: MosaicInput): Record<MosaicSection, (number | null)[]> {
  const rules = { ...dayRules(input), ...logged(input.logs) }
  return Object.fromEntries(
    MOSAIC_SECTIONS.map((id) => [id, days.map((d) => (isOff(input.prefs, id, d) ? null : rules[id](d)))])
  ) as Record<MosaicSection, (number | null)[]>
}
function logged(logs: MosaicLogs) {
  const [weight, workout] = [new Set(logs.weight), new Set(logs.workout)]
  return { weight: (d: string) => (weight.has(d) ? 1 : 0), workout: (d: string) => (workout.has(d) ? 1 : 0) }
}

/** How each section did over one week or one month, counted like the picture's list. */
export function readProgress(days: string[], input: MosaicInput): SectionProgress[] {
  const table = dayTable(days, input)
  const blocks = Math.max(1, Math.floor(days.length / 7))
  return MOSAIC_SECTIONS.flatMap((id): SectionProgress[] => {
    const row = table[id]
    if (row.every((v) => v === null)) return []
    if (id !== "weight" && id !== "workout") {
      return [{ id, unit: "day", done: row.filter((v) => v !== null && v >= 1).length, total: row.filter((v) => v !== null).length }]
    }
    // Weeks, with a month's last few days added to its 4th.
    const weeks = Array.from({ length: blocks }, (_, w) => row.filter((_, i) => Math.min(blocks - 1, Math.floor(i / 7)) === w))
      .map((week) => ({ length: week.length, on: week.some((v) => v !== null), count: week.filter((v) => v).length }))
      .filter((week) => week.on)
    if (id === "weight") return [{ id, unit: "week", done: weeks.filter((w) => w.count).length, total: weeks.length }]
    const goal = (w: { length: number }) => Math.max(1, Math.round((weeklyWorkouts(input.prefs) * w.length) / 7))
    return [{ id, unit: "workout", done: weeks.reduce((s, w) => s + Math.min(goal(w), w.count), 0), total: weeks.reduce((s, w) => s + goal(w), 0) }]
  })
}

/** Medals, lowest first, and how much of the last 30 days each one takes. */
export const MEDALS = [
  { name: "Bronze", share: 0.25 },
  { name: "Silver", share: 0.5 },
  { name: "Gold", share: 0.75 },
  { name: "Diamond", share: 0.9 },
] as const

/** 0 = none yet, then 1 to 4 for MEDALS. */
export type MedalTier = 0 | 1 | 2 | 3 | 4

export type SectionMedal = SectionProgress & { tier: MedalTier }

/** Each section's medal over the 30 days ending on a day. */
function medalsThrough(end: string, input: MosaicInput): SectionMedal[] {
  const { logs, prefs } = input
  const rules = dayRules(input)
  const days = Array.from({ length: 30 }, (_, i) => shiftKey(end, i - 29))
  // Whole weeks for weigh-ins and workouts.
  const month = days.slice(2)
  const weeks = [0, 7, 14, 21].map((i) => month.slice(i, i + 7))

  const progress = (id: MosaicSection): Omit<SectionProgress, "id"> | null => {
    const counts = (d: string) => !isOff(prefs, id, d)
    // The totals never go below half, so a few days can't earn the top medal.
    if (id === "weight") {
      const mine = weeks.filter((w) => w.some(counts))
      const weighed = new Set(logs.weight)
      return { unit: "week", done: mine.filter((w) => w.some((d) => weighed.has(d))).length, total: Math.max(2, mine.length) }
    }
    if (id === "workout") {
      const mine = month.filter(counts)
      const trained = new Set(logs.workout)
      const total = Math.max(1, Math.round((weeklyWorkouts(prefs) * Math.max(14, mine.length)) / 7))
      return { unit: "workout", done: Math.min(total, mine.filter((d) => trained.has(d)).length), total }
    }
    const mine = days.filter(counts).flatMap((d) => rules[id](d) ?? [])
    return mine.length ? { unit: "day", done: mine.filter((v) => v >= 1).length, total: Math.max(15, mine.length) } : null
  }

  return MOSAIC_SECTIONS.flatMap((id) => {
    const p = isSectionOn(prefs, id) ? progress(id) : null
    if (!p) return []
    const tier = MEDALS.filter((m) => p.done >= m.share * p.total - 1e-9).length as MedalTier
    return [{ id, ...p, tier }]
  })
}

/**
 * The medal each section has right now. They never reset: they follow the
 * last 30 days. Not having logged yet today doesn't lower one.
 */
export function readMedals(input: MosaicInput): SectionMedal[] {
  const before = new Map(medalsThrough(shiftKey(input.today, -1), input).map((m) => [m.id, m]))
  return medalsThrough(input.today, input).map((m) => {
    const b = before.get(m.id)
    return b && (b.tier > m.tier || (b.tier === m.tier && b.done / b.total > m.done / m.total)) ? b : m
  })
}

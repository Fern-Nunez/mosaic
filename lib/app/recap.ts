// The weekly and monthly recaps. Pure functions, safe on server or client.

import { inRange, keyToDate, shiftKey, shortLabel } from "@/lib/app/dates"
import { distinctDays, hoursLabel, sum, usd } from "@/lib/app/metrics"
import { netSpent, spentByCategory, type TxType } from "@/lib/app/money"
import {
  dayTable,
  FIRST_MOSAIC_MONTH,
  MOSAIC_SECTIONS,
  monthName,
  monthOf,
  readMedals,
  readMosaic,
  readProgress,
  type MosaicArt,
  type MosaicInput,
  type MosaicLogs,
  type MosaicSection,
  type SectionMedal,
} from "@/lib/app/mosaic"
import { isSectionOn } from "@/lib/app/prefs"

export type RecapKind = "week" | "month"

/** The rows the recap's numbers come from, covering the period and the one before. */
export type RecapRows = {
  transactions: { date: string; amount: number; transaction_type: TxType; category: string | null }[]
  nutrition: { date: string; calories: number | null }[]
  sleep: { date: string; hours: number | null }[]
  weights: { date: string; weight: number; unit: string | null }[]
}

export type RecapData = { rows: RecapRows; logs: MosaicLogs; /** The month's picture, once there are pictures. */ art: MosaicArt | null }

export type Period = { start: string; end: string; prevStart: string; prevEnd: string }

/** The last finished week (Sunday to Saturday) or calendar month. */
export function recapPeriod(kind: RecapKind, today: string): Period {
  if (kind === "week") {
    const end = shiftKey(today, -keyToDate(today).getDay() - 1)
    return { start: shiftKey(end, -6), end, prevStart: shiftKey(end, -13), prevEnd: shiftKey(end, -7) }
  }
  const end = shiftKey(`${monthOf(today)}-01`, -1)
  const start = `${monthOf(end)}-01`
  const prevEnd = shiftKey(start, -1)
  return { start, end, prevStart: `${monthOf(prevEnd)}-01`, prevEnd }
}

/** The month whose picture the recap shows: last month's, or the one going on now. */
export const pictureMonth = (kind: RecapKind, today: string) => (kind === "week" ? monthOf(today) : monthOf(recapPeriod(kind, today).end))

/** "Dec 13 – 19", "Dec 27 – Jan 2", or "December" */
export function periodLabel(kind: RecapKind, p: Period) {
  if (kind === "month") return monthName(monthOf(p.start))
  return `${shortLabel(p.start)} – ${monthOf(p.start) === monthOf(p.end) ? Number(p.end.slice(8)) : shortLabel(p.end)}`
}

export const daysIn = (start: string, end: string) => {
  const out: string[] = []
  for (let d = start; d <= end; d = shiftKey(d, 1)) out.push(d)
  return out
}

/** Was anything at all logged? (A free day with no habits due doesn't count.) */
export function anyLogged({ logs, completions }: Pick<MosaicInput, "logs" | "completions">, { start, end }: Period) {
  const here = (d: string) => inRange(d, start, end)
  return (
    (["nutrition", "workout", "weight", "sleep", "journal"] as const).some((id) => logs[id].some(here)) ||
    logs.supplements.some((s) => here(s.date)) ||
    completions.some((c) => here(c.date))
  )
}

export type RecapNumber = { id: MosaicSection; value: string; label: string; /** Against the period before, like "+25m". */ change: string | null }

/** How a section did, like "6 of 7 days". */
export type RecapNote = { id: MosaicSection; share: number; label: string }

export type Recap = {
  kind: RecapKind
  label: string
  days: string[]
  /** Sections that were on at some point, and how much of each day they did. */
  tiles: { id: MosaicSection; days: (number | null)[] }[]
  numbers: RecapNumber[]
  best: { day: string; done: number; total: number } | null
  steady: RecapNote | null
  work: RecapNote | null
  money: { spent: string; change: string | null; top: { name: string; amount: string } | null } | null
  medals: (SectionMedal & { up: boolean })[]
  picture: { month: string; art: MosaicArt; on: boolean[]; percent: number; /** Sections that count as on, for the shared image. */ sections: MosaicSection[] } | null
}

/** "+3", "−25m". Null with nothing to compare to, or no change. */
const signed = (now: number, before: number | null, show: (v: number) => string = (v) => v.toLocaleString()) => {
  if (before === null) return null
  const diff = now - before
  const size = show(Math.abs(diff))
  return !diff ? null : `${diff > 0 ? "+" : "−"}${size}`
}

/** How much of the habits got done, in percent. */
function habitsRate(row: (number | null)[]) {
  const on = row.filter((v) => v !== null)
  return on.length ? Math.round((on.reduce((a, b) => a + b, 0) / on.length) * 100) : 0
}

/** Sections with something to show, from a period's table. */
function tilesOf(days: string[], input: MosaicInput) {
  const table = dayTable(days, input)
  return MOSAIC_SECTIONS.flatMap((id) => (table[id].some((v) => v !== null) ? [{ id, days: table[id] }] : []))
}

/** The days grid on its own, for the card. */
export function recapTiles(kind: RecapKind, input: MosaicInput) {
  const p = recapPeriod(kind, input.today)
  return tilesOf(daysIn(p.start, p.end), input)
}

export function readRecap(kind: RecapKind, data: RecapData, live: Omit<MosaicInput, "logs">): Recap {
  const { rows, logs, art } = data
  const { prefs, today } = live
  const input: MosaicInput = { ...live, logs }
  const p = recapPeriod(kind, today)
  const days = daysIn(p.start, p.end)
  const now = <T extends { date: string }>(list: T[]) => list.filter((r) => inRange(r.date, p.start, p.end))
  const prev = <T extends { date: string }>(list: T[]) => list.filter((r) => inRange(r.date, p.prevStart, p.prevEnd))

  const tiles = tilesOf(days, input)
  const before = dayTable(daysIn(p.prevStart, p.prevEnd), input)
  const hadBefore = anyLogged(input, { ...p, start: p.prevStart, end: p.prevEnd })

  const numbers = tiles.flatMap(({ id, days: row }): RecapNumber[] => {
    const full = (r: (number | null)[]) => r.filter((v) => v !== null && v >= 1).length
    const n = full(row)
    // Only compared with a period it was on for, when you were using the app.
    const was = hadBefore && before[id].some((v) => v !== null) ? before[id] : null
    switch (id) {
      case "nutrition": {
        const avg = (list: RecapRows["nutrition"]) => (list.length ? Math.round(sum(list, (r) => r.calories) / distinctDays(list)) : null)
        const a = avg(now(rows.nutrition))
        return a === null ? [] : [{ id, value: a.toLocaleString(), label: "calories a day", change: signed(a, avg(prev(rows.nutrition))) }]
      }
      case "sleep": {
        const avg = (list: RecapRows["sleep"]) => {
          const timed = list.filter((r) => r.hours !== null)
          return timed.length ? Math.round((sum(timed, (r) => r.hours) / timed.length) * 60) : null
        }
        const a = avg(now(rows.sleep))
        const time = (m: number) => (m < 60 ? `${m}m` : hoursLabel(m / 60))
        return a === null ? [] : [{ id, value: hoursLabel(a / 60), label: "of sleep a night", change: signed(a, avg(prev(rows.sleep)), time) }]
      }
      case "weight": {
        const last = now(rows.weights).at(-1)
        if (!last) return []
        const base = rows.weights.filter((w) => w.date < p.start && w.unit === last.unit).at(-1)
        const round = (v: number) => Math.round(v * 10) / 10
        return [{ id, value: `${round(last.weight)} ${last.unit === "kg" ? "kg" : "lb"}`, label: "last weigh-in", change: base ? signed(round(last.weight - base.weight), 0) : null }]
      }
      case "habits": {
        const rate = habitsRate(row)
        return [{ id, value: `${rate}%`, label: "of habits done", change: signed(rate, was && habitsRate(was), (v) => `${v}%`) }]
      }
      case "workout":
        return n ? [{ id, value: String(n), label: n === 1 ? "workout day" : "workout days", change: signed(n, was && full(was)) }] : []
      case "journal":
        return n ? [{ id, value: String(n), label: n === 1 ? "day journaled" : "days journaled", change: signed(n, was && full(was)) }] : []
      case "supplements":
        return n ? [{ id, value: String(n), label: n === 1 ? "day of supplements" : "days of supplements", change: signed(n, was && full(was)) }] : []
    }
  })

  // The day with the most sections logged; the latest one if it's a tie.
  let best: Recap["best"] = null
  days.forEach((day, i) => {
    const on = tiles.flatMap((t) => t.days[i] ?? [])
    const done = on.filter((v) => v > 0).length
    if (done && done >= (best?.done ?? 0)) best = { day, done, total: on.length }
  })

  const ranked = readProgress(days, input)
    .filter((s) => isSectionOn(prefs, s.id))
    .map((s): RecapNote => {
      // Half your habits every day is half done, not zero full days.
      if (s.id === "habits") {
        const rate = habitsRate(tiles.find((t) => t.id === "habits")?.days ?? [])
        return { id: s.id, share: rate / 100, label: `${rate}% done` }
      }
      return { id: s.id, share: s.done / s.total, label: `${s.done} of ${s.total} ${s.unit}${s.total === 1 ? "" : "s"}` }
    })
    .sort((a, b) => b.share - a.share)
  const [steady, work] = [ranked[0], ranked[ranked.length - 1]]

  const tx = now(rows.transactions)
  let money: Recap["money"] = null
  if (isSectionOn(prefs, "money") && tx.some((t) => t.transaction_type === "expense")) {
    const spent = Math.round(netSpent(tx))
    const old = prev(rows.transactions)
    const top = [...spentByCategory(tx)].sort((a, b) => b[1] - a[1])[0]
    const diff = old.length ? spent - Math.round(netSpent(old)) : 0
    money = {
      spent: usd.format(spent),
      change: diff ? `${usd.format(Math.abs(diff))} ${diff > 0 ? "more" : "less"} than the ${kind} before` : null,
      top: top ? { name: top[0], amount: usd.format(top[1]) } : null,
    }
  }

  const tiersBefore = new Map(readMedals({ ...input, today: shiftKey(p.start, -1) }).map((m) => [m.id, m.tier]))
  const medals = readMedals({ ...input, today: p.end })
    .filter((m) => m.tier > 0)
    .map((m) => ({ ...m, up: m.tier > (tiersBefore.get(m.id) ?? 0) }))
    .sort((a, b) => b.tier - a.tier)

  const month = pictureMonth(kind, today)
  let picture: Recap["picture"] = null
  if (art && month >= FIRST_MOSAIC_MONTH) {
    const { on, percent } = readMosaic(art, month, input)
    const monthEnd = kind === "week" ? today : p.end
    const table = dayTable(daysIn(`${month}-01`, monthEnd), input)
    // One switched off partway still counts if it was logged at all that month.
    const sections = MOSAIC_SECTIONS.filter((id) => table[id].at(-1) !== null || table[id].some((v) => v))
    picture = { month, art, on, percent, sections }
  }

  return {
    kind,
    label: periodLabel(kind, p),
    days,
    tiles,
    numbers,
    best,
    steady: steady && steady.share > 0 ? steady : null,
    work: work && work !== steady && work.share < 0.75 ? work : null,
    money,
    medals,
    picture,
  }
}

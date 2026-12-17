// Matching bank charges to subscriptions, and spotting new ones. No I/O here.

import { dateKey, keyToDate, shiftKey } from "@/lib/app/dates"

export type Cycle = "weekly" | "monthly" | "quarterly" | "yearly"

export type BankCharge = {
  date: string
  amount: number
  description: string | null
  account_id: string | null
  category: string | null
  payment_method?: string | null
}

export type SavedSubscription = {
  id: string
  name: string
  bank_name: string | null
  amount: number
  billing_cycle: Cycle
  account_id: string | null
  due_date: string | null
}

export type SubscriptionSuggestion = {
  /** What gets remembered when you dismiss it. */
  id: string
  name: string
  amount: number
  billing_cycle: Cycle
  account_id: string | null
  category: string | null
  due_date: string
}

const gap = (a: string, b: string) => Math.round((keyToDate(b).getTime() - keyToDate(a).getTime()) / 86_400_000)
const cents = (n: number) => Math.round(n * 100)

/** "NETFLIX.COM 8665797172 CA" and "Netflix" both become "netflix". */
export function merchantKey(name: string | null | undefined): string {
  return (name ?? "")
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/\.(com|net|org|co|io|tv|ai)\b/g, " ")
    .replace(/[^a-z0-9+ ]+/g, " ")
    .split(/\s+/)
    .filter((w) => w && !/^\d{3,}$/.test(w) && !/^(inc|llc|ltd|corp|www|the)$/.test(w))
    .join(" ")
}

/** `n` billing cycles after a date. The 31st lands on the last day of shorter months. */
export function addCycles(key: string, cycle: Cycle, n: number): string {
  if (cycle === "weekly") return shiftKey(key, 7 * n)
  const d = keyToDate(key)
  const month = d.getMonth() + n * { monthly: 1, quarterly: 3, yearly: 12 }[cycle]
  const last = new Date(d.getFullYear(), month + 1, 0, 12).getDate()
  return dateKey(new Date(d.getFullYear(), month, Math.min(d.getDate(), last), 12))
}

const DAYS: Record<Cycle, number> = { weekly: 7, monthly: 30.44, quarterly: 91.3, yearly: 365.25 }
/** How far from its usual day a charge can land and still be this subscription. */
const SLACK: Record<Cycle, number> = { weekly: 2, monthly: 7, quarterly: 10, yearly: 14 }
/** Close enough to the usual day that the usual day stays (weekends, time zones). */
const SAME_DAY = 4

/** The renewal date nearest a charge, and the one after it. */
function nearestRenewal(due: string, cycle: Cycle, date: string) {
  const guess = Math.round(gap(due, date) / DAYS[cycle])
  let best = { off: Infinity, next: date }
  for (const n of [guess - 1, guess, guess + 1]) {
    const off = Math.abs(gap(addCycles(due, cycle, n), date))
    if (off < best.off) best = { off, next: addCycles(due, cycle, n + 1) }
  }
  return best
}

function sameName(sub: Pick<SavedSubscription, "name" | "bank_name">, merchant: string): boolean {
  if (!merchant) return false
  if (sub.bank_name) return merchantKey(sub.bank_name) === merchant
  const name = merchantKey(sub.name)
  if (name === merchant) return true
  // Whole words, so "Max" isn't found in "Maxwell's".
  const [short, long] = name.length < merchant.length ? [name, merchant] : [merchant, name]
  return short.length >= 4 && ` ${long} `.includes(` ${short} `)
}

/** Prices change, but a $900 laptop isn't your $10.99 Apple Music. */
const similarPrice = (a: number, b: number) => Math.max(a, b) <= Math.min(a, b) * 1.35

/** The subscription a bank charge is for, or null. The closest price wins. */
export function findSubscription<S extends SavedSubscription>(
  subs: S[],
  charge: Pick<BankCharge, "date" | "amount" | "description">
): S | null {
  const merchant = merchantKey(charge.description)
  return (
    subs
      .filter(
        (s) =>
          sameName(s, merchant) &&
          similarPrice(s.amount, charge.amount) &&
          (!s.due_date || nearestRenewal(s.due_date, s.billing_cycle, charge.date).off <= SLACK[s.billing_cycle])
      )
      .sort((a, b) => Math.abs(a.amount - charge.amount) - Math.abs(b.amount - charge.amount))[0] ?? null
  )
}

/** The next renewal after a charge: the usual day, or a new one if the charge has clearly moved. */
export function nextRenewal(sub: Pick<SavedSubscription, "due_date" | "billing_cycle">, chargedOn: string): string {
  const fromCharge = addCycles(chargedOn, sub.billing_cycle, 1)
  if (!sub.due_date) return fromCharge
  const { off, next } = nearestRenewal(sub.due_date, sub.billing_cycle, chargedOn)
  if (off > SAME_DAY) return fromCharge
  return next > sub.due_date ? next : sub.due_date
}

const SPACING: [Cycle, number, number][] = [
  ["weekly", 6, 8],
  ["monthly", 26, 35],
  ["quarterly", 85, 97],
  ["yearly", 355, 375],
]

/** The cycle every charge in the list is spaced by (oldest first), or null. */
function steadyCycle(charges: BankCharge[]): Cycle | null {
  const gaps = charges.slice(1).map((c, i) => gap(charges[i].date, c.date))
  return SPACING.find(([, min, max]) => gaps.length > 0 && gaps.every((g) => g >= min && g <= max))?.[0] ?? null
}

// Places you can happen to visit twice, a month apart, for the same price.
const EVERYDAY = ["Food", "Groceries", "Transportation", "Shopping"]
const PEOPLE = ["zelle", "venmo", "cash_app"]

/**
 * Charges that repeat on a schedule and aren't subscriptions yet. Two in a
 * row are enough when the price is identical and it's the only thing you buy
 * there; otherwise it takes three (four for weekly).
 */
export function suggestSubscriptions(
  charges: BankCharge[],
  subs: SavedSubscription[],
  dismissed: string[],
  today: string
): SubscriptionSuggestion[] {
  const groups = new Map<string, BankCharge[]>()
  for (const c of [...charges].sort((a, b) => a.date.localeCompare(b.date))) {
    const key = merchantKey(c.description)
    if (!key || PEOPLE.includes(c.payment_method ?? "")) continue
    const id = `${key}|${c.account_id ?? ""}`
    groups.set(id, [...(groups.get(id) ?? []), c])
  }

  const found: SubscriptionSuggestion[] = []
  const consider = (list: BankCharge[], id: string, whole: boolean) => {
    const cycle = steadyCycle(list)
    if (!cycle) return false
    const last = list[list.length - 1]
    const prices = list.map((c) => c.amount)
    const everyday = EVERYDAY.includes(last.category ?? "")
    const same = prices.every((p) => cents(p) === cents(prices[0]))
    const enough = cycle === "weekly" ? list.length >= 4 && !everyday : list.length >= 3 || (whole && same && !everyday)
    if (!enough || !similarPrice(Math.min(...prices), Math.max(...prices))) return false
    // Stopped charging: probably canceled.
    if (gap(last.date, today) > DAYS[cycle] + SLACK[cycle] + 3) return true
    if (dismissed.includes(id)) return true
    const name = last.description!.trim()
    const merchant = merchantKey(name)
    const have = subs.some(
      (s) =>
        (sameName(s, merchant) && similarPrice(s.amount, last.amount)) ||
        (s.billing_cycle === cycle &&
          cents(s.amount) === cents(last.amount) &&
          (!s.account_id || s.account_id === last.account_id))
    )
    if (have) return true
    let due = addCycles(last.date, cycle, 1)
    for (let n = 2; due < today; n++) due = addCycles(last.date, cycle, n)
    found.push({
      id,
      name,
      amount: last.amount,
      billing_cycle: cycle,
      account_id: last.account_id,
      category: last.category,
      due_date: due,
    })
    return true
  }

  for (const [groupId, list] of groups) {
    const key = groupId.split("|")[0]
    if (consider(list, key, true)) continue
    // Several things from one place, like iCloud and Apple Music: go by price.
    const byPrice = new Map<number, BankCharge[]>()
    for (const c of list) byPrice.set(cents(c.amount), [...(byPrice.get(cents(c.amount)) ?? []), c])
    for (const [price, some] of byPrice) consider(some, `${key}:${price}`, false)
  }
  return found.sort((a, b) => a.due_date.localeCompare(b.due_date))
}

/** Everything to remember so a deleted subscription isn't suggested again. */
export const dismissalIds = (merchant: string, amount: number) => [
  merchantKey(merchant),
  `${merchantKey(merchant)}:${cents(amount)}`,
]

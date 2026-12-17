// Turns Plaid's accounts and transactions into Mosaic's. No I/O here.

import type { TxType } from "@/lib/app/money"

export type PlaidAccount = {
  account_id: string
  name: string
  official_name: string | null
  mask: string | null
  type: string
  subtype: string | null
  balances: { current: number | null; available: number | null; limit: number | null }
}

export type PlaidTransaction = {
  transaction_id: string
  account_id: string
  /** Positive = money out, negative = money in. */
  amount: number
  date: string
  authorized_date: string | null
  merchant_name: string | null
  name: string | null
  pending: boolean
  pending_transaction_id: string | null
  personal_finance_category: { primary: string; detailed: string } | null
}

/** Mosaic's account_type, or null for ones Mosaic doesn't track (loans). */
export function accountType(a: Pick<PlaidAccount, "type" | "subtype">): string | null {
  if (a.type === "credit") return "credit_card"
  if (a.type === "investment" || a.type === "brokerage") return "investment"
  if (a.type !== "depository") return null
  if (a.subtype === "checking") return "checking"
  if (a.subtype === "prepaid" || a.subtype === "paypal") return "debit"
  return "savings"
}

/** The day you paid, not the day it cleared, when the bank says. */
export const paidOn = (t: Pick<PlaidTransaction, "date" | "authorized_date">) => t.authorized_date ?? t.date

const PEOPLE_APPS: [RegExp, string][] = [
  [/zelle/i, "zelle"],
  [/venmo/i, "venmo"],
  [/cash ?app/i, "cash_app"],
]

function spendingCategory(primary: string, detailed: string): string {
  switch (primary) {
    case "FOOD_AND_DRINK":
      return detailed.endsWith("_GROCERIES") ? "Groceries" : "Food"
    case "ENTERTAINMENT":
      return /TV_AND_MOVIES|MUSIC_AND_AUDIO/.test(detailed) ? "Streaming" : "Entertainment"
    case "GENERAL_MERCHANDISE":
      return "Shopping"
    case "HOME_IMPROVEMENT":
      return "Housing"
    case "MEDICAL":
      return "Medical"
    case "PERSONAL_CARE":
      return "Personal"
    case "GENERAL_SERVICES":
      return detailed.endsWith("_AUTOMOTIVE") ? "Transportation" : "Bills"
    case "GOVERNMENT_AND_NON_PROFIT":
      return detailed.endsWith("_DONATIONS") ? "Gifts" : "Bills"
    case "TRANSPORTATION":
      return "Transportation"
    case "TRAVEL":
      return "Travel"
    case "RENT_AND_UTILITIES":
      return detailed.endsWith("_RENT") ? "Housing" : "Utilities"
    case "LOAN_PAYMENTS":
      if (detailed.includes("MORTGAGE")) return "Housing"
      return detailed.includes("CAR_PAYMENT") ? "Transportation" : "Bills"
    case "BANK_FEES":
      return "Bills"
    default:
      return "Other"
  }
}

export type Classified = { transaction_type: TxType; category: string; payment_method: string | null }

/**
 * What a bank transaction counts as, or null when it's only your own money
 * moving (paying off a card, checking to savings), which would otherwise be
 * counted twice.
 */
export function classify(t: PlaidTransaction, account: string): Classified | null {
  if (!t.amount) return null
  const primary = t.personal_finance_category?.primary ?? "OTHER"
  const detailed = t.personal_finance_category?.detailed ?? "OTHER"
  const moneyIn = t.amount < 0
  const isCredit = account === "credit_card"
  const transfer = primary.startsWith("TRANSFER_")

  if (detailed === "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT" || primary === "LOAN_DISBURSEMENTS") return null
  // Money landing on a card as a payment or transfer is you paying it off.
  if (moneyIn && (primary === "LOAN_PAYMENTS" || (isCredit && transfer))) return null

  if (transfer || primary === "OTHER") {
    const app = PEOPLE_APPS.find(([re]) => re.test(`${t.merchant_name ?? ""} ${t.name ?? ""}`))?.[1]
    // Same as logging it by hand: someone sending you money is "Paid back".
    if (app) return { transaction_type: moneyIn ? "reimbursement" : "expense", category: "Other", payment_method: app }
    if (/ACCOUNT_TRANSFER|SAVINGS|INVESTMENT|CRYPTO|FROM_APPS|CASH_ADVANCES/.test(detailed)) return null
  }

  if (!moneyIn) {
    return { transaction_type: "expense", category: spendingCategory(primary, detailed), payment_method: account }
  }
  if (primary === "INCOME" || (!isCredit && (transfer || primary === "OTHER"))) {
    return { transaction_type: "income", category: "Income", payment_method: account }
  }
  // Anything else coming in is a refund: it comes off what you spent.
  return { transaction_type: "reimbursement", category: spendingCategory(primary, detailed), payment_method: account }
}

export type ManualRow = {
  id: string
  date: string
  amount: number
  transaction_type: TxType
  account_id: string | null
  description: string | null
}

const MATCH_DAYS = 3
const dayNumber = (key: string) => Date.parse(`${key}T00:00:00Z`) / 86_400_000

/**
 * The entry you logged by hand for this same purchase, if there is one: same
 * amount and direction, within 3 days, not tied to another account. Closest
 * date wins.
 */
export function findManual(
  rows: ManualRow[],
  t: { date: string; amount: number; transaction_type: TxType; account_id: string }
): ManualRow | null {
  let best: ManualRow | null = null
  let bestGap = MATCH_DAYS + 1
  for (const r of rows) {
    if (Math.round(r.amount * 100) !== Math.round(t.amount * 100)) continue
    if ((r.transaction_type === "expense") !== (t.transaction_type === "expense")) continue
    if (r.account_id && r.account_id !== t.account_id) continue
    const gap = Math.abs(dayNumber(r.date) - dayNumber(t.date))
    if (gap < bestGap) {
      best = r
      bestGap = gap
    }
  }
  return best
}

const LOGGED_DAYS = 5

/**
 * The charge Mosaic logged itself when a subscription renewed. Goes by name
 * instead of amount, so a price change doesn't count it twice.
 */
export function findLogged(
  rows: ManualRow[],
  subscription: { name: string },
  t: { date: string; account_id: string }
): ManualRow | null {
  return (
    rows
      .filter(
        (r) =>
          r.transaction_type === "expense" &&
          r.description === subscription.name &&
          (!r.account_id || r.account_id === t.account_id) &&
          Math.abs(dayNumber(r.date) - dayNumber(t.date)) <= LOGGED_DAYS
      )
      .sort((a, b) => Math.abs(dayNumber(a.date) - dayNumber(t.date)) - Math.abs(dayNumber(b.date) - dayNumber(t.date)))[0] ?? null
  )
}

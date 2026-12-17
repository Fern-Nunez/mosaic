// Loads everything the Trends tab and category pages chart. Server-only:
// call it from a server component with the server Supabase client.

import type { SupabaseClient } from "@supabase/supabase-js"

import type { TxType } from "@/lib/app/money"
import { readPrefs, type AppPrefs } from "@/lib/app/prefs"
import type { CardioActivity } from "@/lib/app/workouts"
import { DEFAULT_NUTRITION_GOALS, DEFAULT_SUGAR_GOAL } from "@/lib/stats"
import { dateKey, earliestNeeded, shiftKey, type RangeId } from "@/lib/app/dates"

export const TREND_CATEGORIES = [
  "money",
  "nutrition",
  "workout",
  "weight",
  "sleep",
  "journal",
  "habits",
  "supplements",
] as const

export type TrendCategory = (typeof TREND_CATEGORIES)[number]

export function isTrendCategory(value: string): value is TrendCategory {
  return (TREND_CATEGORIES as readonly string[]).includes(value)
}

export type TrendData = {
  transactions: { id: string; date: string; amount: number; transaction_type: TxType; category: string | null; description: string | null; payment_method: string | null }[]
  nutrition: { id: string; date: string; meal_type: string | null; food_name: string; calories: number | null; protein: number | null; carbs: number | null; fat: number | null; fiber: number | null }[]
  gym: { id: string; date: string; exercise: string; sets: number | null; reps: number | null; weight: number | null; unit: string | null }[]
  runs: { id: string; date: string; distance_miles: number; duration_seconds: number }[]
  /** Rides, swims, walks and hikes. Empty until the cardio migration is run. */
  cardio: { id: string; date: string; activity: CardioActivity; distance: number | null; distance_unit: string | null; duration_seconds: number | null }[]
  cardioReady: boolean
  sleep: { id: string; date: string; hours: number | null; score: number | null }[]
  journal: { id: string; date: string; title: string | null; entry: string; mood: string | null }[]
  /** Weigh-ins in the window plus the one right before it, oldest first. */
  weights: { id: string; date: string; weight: number; unit: string | null }[]
  /** The 5 latest weigh-ins, oldest first, whatever the range. */
  recentWeights: { id: string; date: string; weight: number; unit: string | null }[]
  supplements: { id: string; date: string; name: string; dose: number | null; unit: string | null }[]
  /** Active supplements in the user's stack. */
  stack: { id: string; name: string; dose: number | null; unit: string | null; timing: string | null }[]
  /** False when the supplements migration hasn't been run yet. */
  supplementsReady: boolean
  goals: { calories: number; protein: number; carbs: number; fat: number; fiber: number; sugar: number }
  /** How generous the meal-photo estimate is ("low" | "middle" | "high"). */
  estimateLevel: string
  /** Category settings from the gear menu. */
  prefs: AppPrefs
  /** False until the app_prefs migration has been run. */
  prefsReady: boolean
  /** Cards and bank accounts. Only loaded for the Money page. */
  accounts: { id: string; name: string; account_type: string; institution: string | null; last_four: string | null; credit_limit: number | null; credit_used: number; payment_due_date: string | null; /** Only for accounts connected through Plaid. */ current_balance: number | null; /** Synced from a bank, not added by hand. */ connected: boolean }[]
  /** Active subscriptions. Only loaded for the Money page. */
  subscriptions: { id: string; name: string; /** What the bank calls it, once matched. */ bank_name: string | null; amount: number; billing_cycle: string; category: string | null; account_id: string | null; due_date: string | null }[]
}

/**
 * Fetches the current period and the one before it (for the "vs this time
 * last month" numbers).
 */
export async function loadTrendData(
  supabase: SupabaseClient,
  userId: string,
  workspace: string,
  range: RangeId,
  only?: string
): Promise<TrendData> {
  // Based on the server's yesterday, since its clock can be a day ahead of
  // the phone (UTC on Vercel), plus two days of slack.
  const serverYesterday = shiftKey(dateKey(new Date()), -1)
  // At least the last 9 days, so "this week" (Sunday on) works on the D range too.
  const rangeSince = shiftKey(earliestNeeded(serverYesterday, range), -2)
  const weekSince = shiftKey(serverYesterday, -8)
  const sinceKey = rangeSince < weekSince ? rangeSince : weekSince
  // Money always goes back to the 1st, for the budget bar on the Trends card.
  const monthSince = shiftKey(`${serverYesterday.slice(0, 8)}01`, -2)
  const moneySince = monthSince < sinceKey ? monthSince : sinceKey
  const want = (c: string) => !only || only === c

  const scoped = (table: string, columns: string, since = sinceKey) =>
    supabase
      .from(table)
      .select(columns)
      .eq("user_id", userId)
      .eq("workspace", workspace)
      .gte("date", since)
      .order("date", { ascending: true })

  const empty = Promise.resolve({ data: [], error: null })

  const [transactions, nutrition, gym, runs, cardio, sleep, journal, weights, before, supplements, stack, settings, lastWeights, accounts, subscriptions] =
    await Promise.all([
      want("money") ? scoped("transactions", "id, date, amount, transaction_type, category, description, payment_method", moneySince) : empty,
      want("nutrition") ? scoped("nutrition", "id, date, meal_type, food_name, calories, protein, carbs, fat, fiber") : empty,
      want("workout") ? scoped("gym_weight", "id, date, exercise, sets, reps, weight, unit") : empty,
      want("workout") ? scoped("runs", "id, date, distance_miles, duration_seconds") : empty,
      want("workout") ? scoped("cardio", "id, date, activity, distance, distance_unit, duration_seconds") : empty,
      want("sleep") ? scoped("sleep", "id, date, hours, score") : empty,
      want("journal") ? scoped("journal", "id, date, title, entry, mood") : empty,
      want("weight")
        ? scoped("personal_weight", "id, date, weight, unit").not("weight", "is", null)
        : empty,
      // The last weigh-in before the window, so "change" has a baseline.
      want("weight")
        ? supabase
            .from("personal_weight")
            .select("id, date, weight, unit")
            .eq("user_id", userId)
            .eq("workspace", workspace)
            .lt("date", sinceKey)
            .not("weight", "is", null)
            .order("date", { ascending: false })
            .limit(1)
        : empty,
      want("supplements")
        ? scoped("supplement_logs", "id, date, name, dose, unit")
        : empty,
      want("supplements")
        ? supabase
            .from("supplements")
            .select("id, name, dose, unit, timing")
            .eq("user_id", userId)
            .eq("workspace", workspace)
            .eq("is_active", true)
            .order("position", { ascending: true })
        : empty,
      // "*" so this still works before newer columns (app_prefs) exist.
      supabase.from("user_settings").select("*").eq("user_id", userId).maybeSingle(),
      // The 5 latest weigh-ins whenever they were, for the Trends card.
      want("weight")
        ? supabase
            .from("personal_weight")
            .select("id, date, weight, unit")
            .eq("user_id", userId)
            .eq("workspace", workspace)
            .not("weight", "is", null)
            .order("date", { ascending: false })
            .limit(5)
        : empty,
      only === "money"
        ? supabase
            .from("accounts")
            // "*" so this still works before the Plaid migration adds current_balance.
            .select("*")
            .eq("user_id", userId)
            .eq("workspace", workspace)
            .order("created_at", { ascending: true })
        : empty,
      only === "money"
        ? supabase
            .from("subscriptions")
            // "*" so this still works before the subscription_sync migration adds bank_name.
            .select("*")
            .eq("user_id", userId)
            .eq("workspace", workspace)
            .eq("is_active", true)
            .order("due_date", { ascending: true, nullsFirst: false })
        : empty,
    ])

  const rows = <T,>(res: { data: unknown }) => (Array.isArray(res.data) ? (res.data as T[]) : [])
  const num = (v: unknown) => (v == null ? null : Number(v))
  const goals = (settings.data ?? {}) as {
    calorie_goal?: number | null
    protein_goal?: number | null
    carb_goal?: number | null
    fat_goal?: number | null
    fiber_goal?: number | null
    sugar_goal?: number | null
    estimate_level?: string | null
    app_prefs?: unknown
  }

  return {
    transactions: rows<TrendData["transactions"][number]>(transactions).map((t) => ({ ...t, amount: Number(t.amount) })),
    nutrition: rows<TrendData["nutrition"][number]>(nutrition).map((n) => ({
      ...n,
      calories: num(n.calories),
      protein: num(n.protein),
      carbs: num(n.carbs),
      fat: num(n.fat),
      fiber: num(n.fiber),
    })),
    gym: rows<TrendData["gym"][number]>(gym).map((g) => ({ ...g, weight: num(g.weight) })),
    runs: rows<TrendData["runs"][number]>(runs).map((r) => ({ ...r, distance_miles: Number(r.distance_miles) })),
    cardio: rows<TrendData["cardio"][number]>(cardio).map((c) => ({ ...c, distance: num(c.distance) })),
    cardioReady: !cardio.error,
    sleep: rows<TrendData["sleep"][number]>(sleep).map((s) => ({ ...s, hours: num(s.hours) })),
    journal: rows<TrendData["journal"][number]>(journal),
    weights: [...rows<TrendData["weights"][number]>(before), ...rows<TrendData["weights"][number]>(weights)].map((w) => ({
      ...w,
      weight: Number(w.weight),
    })),
    recentWeights: rows<TrendData["weights"][number]>(lastWeights)
      .map((w) => ({ ...w, weight: Number(w.weight) }))
      .reverse(),
    supplements: rows<TrendData["supplements"][number]>(supplements).map((s) => ({ ...s, dose: num(s.dose) })),
    supplementsReady: !supplements.error,
    stack: rows<TrendData["stack"][number]>(stack).map((s) => ({ ...s, dose: num(s.dose) })),
    goals: {
      calories: goals.calorie_goal ?? DEFAULT_NUTRITION_GOALS.calories,
      protein: goals.protein_goal ?? DEFAULT_NUTRITION_GOALS.protein,
      carbs: goals.carb_goal ?? DEFAULT_NUTRITION_GOALS.carbs,
      fat: goals.fat_goal ?? DEFAULT_NUTRITION_GOALS.fat,
      fiber: goals.fiber_goal ?? DEFAULT_NUTRITION_GOALS.fiber,
      sugar: goals.sugar_goal ?? DEFAULT_SUGAR_GOAL,
    },
    estimateLevel: goals.estimate_level ?? "low",
    prefs: readPrefs(goals.app_prefs),
    prefsReady: settings.data ? "app_prefs" in settings.data : true,
    accounts: rows<TrendData["accounts"][number]>(accounts).map((a) => ({
      id: a.id,
      name: a.name,
      account_type: a.account_type,
      institution: a.institution,
      last_four: a.last_four,
      credit_limit: num(a.credit_limit),
      credit_used: Number(a.credit_used) || 0,
      payment_due_date: a.payment_due_date,
      current_balance: num(a.current_balance),
      connected: Boolean((a as { plaid_item_id?: string | null }).plaid_item_id),
    })),
    subscriptions: rows<TrendData["subscriptions"][number]>(subscriptions).map((s) => ({
      id: s.id,
      name: s.name,
      bank_name: s.bank_name ?? null,
      amount: Number(s.amount),
      billing_cycle: s.billing_cycle,
      category: s.category,
      account_id: s.account_id,
      due_date: s.due_date,
    })),
  }
}

import "server-only"

import type { SupabaseClient } from "@supabase/supabase-js"

import { dateKey, shiftKey } from "@/lib/app/dates"
import art from "@/lib/app/mosaic-art.json"
import { artIndex, FIRST_MOSAIC_MONTH, monthOf, nextMonth, type MosaicArt, type MosaicLogs } from "@/lib/app/mosaic"

/** Supabase returns at most this many rows at a time. */
const PAGE = 1000

/** The picture for each month from one to another, both included. */
export function mosaicArt(from: string, to: string): Record<string, MosaicArt> {
  const out: Record<string, MosaicArt> = {}
  for (let m = from < FIRST_MOSAIC_MONTH ? FIRST_MOSAIC_MONTH : from; m <= to; m = nextMonth(m)) {
    out[m] = art[artIndex(m, art.length)] as MosaicArt
  }
  return out
}

/** The months it could be on the phone right now; its clock can be a day off from the server's. */
export function currentMonths() {
  const now = dateKey(new Date())
  return { from: monthOf(shiftKey(now, -1)), to: monthOf(shiftKey(now, 1)) }
}

/** Logs for this month's picture and the medals, which look back 30 days. */
export function loadRecentLogs(supabase: SupabaseClient, userId: string, workspace: string) {
  const from = monthOf(shiftKey(dateKey(new Date()), -32))
  return loadMosaicLogs(supabase, userId, workspace, from, currentMonths().to)
}

/** Every row of a table in some days, oldest first, past Supabase's limit. */
export async function loadRows<T>(
  supabase: SupabaseClient,
  userId: string,
  workspace: string,
  table: string,
  columns: string,
  from: string,
  /** The day after the last one. */
  before: string
): Promise<T[]> {
  const out: T[] = []
  for (;;) {
    const { data } = await supabase
      .from(table)
      .select(columns)
      .eq("user_id", userId)
      .eq("workspace", workspace)
      .gte("date", from)
      .lt("date", before)
      .order("date")
      .order("id")
      .range(out.length, out.length + PAGE - 1)
    // A missing table (migration not run) just counts as nothing logged.
    if (!data?.length) return out
    out.push(...(data as T[]))
    if (data.length < PAGE) return out
  }
}

/** Which days each section was logged, from the 1st of one month to the end of another. */
export async function loadMosaicLogs(
  supabase: SupabaseClient,
  userId: string,
  workspace: string,
  from: string,
  to: string
): Promise<MosaicLogs> {
  const rows = <T,>(table: string, columns: string) =>
    loadRows<T>(supabase, userId, workspace, table, columns, `${from}-01`, `${nextMonth(to)}-01`)
  const days = async (table: string) => [...new Set((await rows<{ date: string }>(table, "date")).map((r) => r.date))]

  const [nutrition, gym, runs, cardio, slots, weights, sleep, journal, supplements, stack] = await Promise.all([
    days("nutrition"),
    days("gym_weight"),
    days("runs"),
    days("cardio"),
    rows<{ date: string; status: string }>("workout_slot_logs", "date, status"),
    days("personal_weight"),
    days("sleep"),
    days("journal"),
    rows<{ name: string; date: string }>("supplement_logs", "name, date"),
    supabase.from("supplements").select("*").eq("user_id", userId).eq("workspace", workspace).eq("is_active", true),
  ])
  const trained = slots.filter((s) => s.status === "done").map((s) => s.date)
  return {
    nutrition,
    workout: [...new Set([...gym, ...runs, ...cardio, ...trained])],
    weight: weights,
    sleep,
    journal,
    supplements,
    stack: ((stack.data ?? []) as MosaicLogs["stack"]).map(({ id, name, created_at }) => ({ id, name, created_at })),
  }
}

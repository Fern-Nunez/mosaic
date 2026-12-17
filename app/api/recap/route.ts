import { cookies } from "next/headers"
import { NextResponse } from "next/server"

import { dateKey, shiftKey } from "@/lib/app/dates"
import { monthOf } from "@/lib/app/mosaic"
import { loadMosaicLogs, loadRows, mosaicArt } from "@/lib/app/mosaic-data"
import { pictureMonth, recapPeriod, type RecapData, type RecapRows } from "@/lib/app/recap"
import { createClient } from "@/lib/supabase/server"

/** What the recap of the last finished week or month needs. */
export async function GET(request: Request) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 })

  // The phone's own date, which can be a day off from the server's.
  const query = new URL(request.url).searchParams
  const kind = query.get("kind")
  const today = query.get("today") ?? ""
  const now = dateKey(new Date())
  if ((kind !== "week" && kind !== "month") || ![-1, 0, 1].some((d) => shiftKey(now, d) === today)) {
    return NextResponse.json({ error: "Not a recap." }, { status: 400 })
  }

  const workspace = (await cookies()).get("mosaic-workspace")?.value ?? "personal"
  const p = recapPeriod(kind, today)
  const rows = <T,>(table: string, columns: string) => loadRows<T>(supabase, user.id, workspace, table, columns, p.prevStart, shiftKey(p.end, 1))
  const month = pictureMonth(kind, today)

  const [transactions, nutrition, sleep, weights, earlier, logs] = await Promise.all([
    rows<RecapRows["transactions"][number]>("transactions", "date, amount, transaction_type, category"),
    rows<RecapRows["nutrition"][number]>("nutrition", "date, calories"),
    rows<RecapRows["sleep"][number]>("sleep", "date, hours"),
    rows<{ date: string; weight: number | null; unit: string | null }>("personal_weight", "date, weight, unit"),
    // The last weigh-in before all that, so there's something to compare to.
    supabase
      .from("personal_weight")
      .select("date, weight, unit")
      .eq("user_id", user.id)
      .eq("workspace", workspace)
      .lt("date", p.prevStart)
      .not("weight", "is", null)
      .order("date", { ascending: false })
      .limit(1),
    // Back 31 days from the start, for the medals you had going in.
    loadMosaicLogs(supabase, user.id, workspace, monthOf(shiftKey(p.start, -31)), month > monthOf(p.end) ? month : monthOf(p.end)),
  ])

  const num = (v: unknown) => (v == null ? null : Number(v))
  const data: RecapData = {
    rows: {
      transactions: transactions.map((t) => ({ ...t, amount: Number(t.amount) })),
      nutrition: nutrition.map((n) => ({ ...n, calories: num(n.calories) })),
      sleep: sleep.map((s) => ({ ...s, hours: num(s.hours) })),
      weights: [...(earlier.data ?? []), ...weights].flatMap((w) => (w.weight == null ? [] : [{ ...w, weight: Number(w.weight) }])),
    },
    logs,
    art: mosaicArt(month, month)[month] ?? null,
  }
  return NextResponse.json(data)
}

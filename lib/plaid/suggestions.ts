import "server-only"

import type { SupabaseClient } from "@supabase/supabase-js"

import { dateKey, shiftKey } from "@/lib/app/dates"
import type { AppPrefs } from "@/lib/app/prefs"
import { suggestSubscriptions, type BankCharge, type SavedSubscription, type SubscriptionSuggestion } from "@/lib/app/subscriptions"

const PAGE = 1000

/** Repeat bank charges that aren't subscriptions yet. Looks back far enough to catch yearly ones. */
export async function loadSuggestions(
  supabase: SupabaseClient,
  userId: string,
  workspace: string,
  prefs: AppPrefs,
  subscriptions: SavedSubscription[]
): Promise<SubscriptionSuggestion[]> {
  if (prefs.moneyMode !== "auto") return []
  const today = dateKey(new Date())
  const charges: BankCharge[] = []
  for (let page = 0; page < 5; page++) {
    const { data, error } = await supabase
      .from("transactions")
      .select("date, amount, description, account_id, category, payment_method")
      .eq("user_id", userId)
      .eq("workspace", workspace)
      .eq("transaction_type", "expense")
      .not("plaid_transaction_id", "is", null)
      .gte("date", shiftKey(today, -400))
      .order("date", { ascending: false })
      .order("id", { ascending: true })
      .range(page * PAGE, (page + 1) * PAGE - 1)
    if (error) return []
    charges.push(...data.map((t) => ({ ...t, amount: Number(t.amount) })))
    if (data.length < PAGE) break
  }
  const hidden = prefs.hiddenAccounts ?? []
  return suggestSubscriptions(
    charges.filter((c) => !c.account_id || !hidden.includes(c.account_id)),
    subscriptions,
    prefs.dismissedSubscriptions ?? [],
    today
  )
}

import "server-only"

import type { SupabaseClient } from "@supabase/supabase-js"

import { shiftKey } from "@/lib/app/dates"
import { findSubscription, nextRenewal, type SavedSubscription } from "@/lib/app/subscriptions"
import { decryptSecret } from "@/lib/crypto"
import { plaid, PlaidError, type PlaidKeys } from "@/lib/plaid/client"
import {
  accountType,
  classify,
  findLogged,
  findManual,
  paidOn,
  type Classified,
  type ManualRow,
  type PlaidAccount,
  type PlaidTransaction,
} from "@/lib/plaid/map"

export type PlaidItem = {
  id: string
  user_id: string
  workspace: string
  access_token: string
  institution_name: string | null
  import_since: string
  sync_cursor: string | null
}

type SyncPage = {
  added: PlaidTransaction[]
  modified: PlaidTransaction[]
  removed: { transaction_id: string }[]
  has_more: boolean
  next_cursor: string
  transactions_update_status?: string
}

type NewRow = Classified & {
  user_id: string
  workspace: string
  account_id: string
  plaid_transaction_id: string
  date: string
  amount: number
  description: string | null
}

function check(res: { error: { message: string } | null }) {
  if (res.error) throw new Error(res.error.message)
}

/**
 * Saves the bank's accounts and balances. One you already added by hand
 * (same kind, same last four) is linked instead of added twice, so its
 * name, due date and subscriptions stay.
 */
async function saveAccounts(supabase: SupabaseClient, item: PlaidItem, accounts: PlaidAccount[]) {
  const existing = await supabase
    .from("accounts")
    .select("id, account_type, last_four, plaid_account_id, plaid_item_id")
    .eq("user_id", item.user_id)
    .eq("workspace", item.workspace)
  check(existing)
  const rows = existing.data ?? []
  const linked = new Map<string, { id: string; type: string }>()
  const kind = (t: string) => (t === "debit" ? "checking" : t)

  for (const a of accounts) {
    const type = accountType(a)
    if (!type) continue
    const balances =
      type === "credit_card"
        ? {
            credit_used: a.balances.current ?? 0,
            ...(a.balances.limit != null ? { credit_limit: a.balances.limit } : {}),
          }
        : { current_balance: a.balances.current }

    const already = rows.find((r) => r.plaid_account_id === a.account_id)
    const byHand = rows.filter(
      (r) => !r.plaid_item_id && a.mask && r.last_four === a.mask && kind(r.account_type) === kind(type)
    )
    const match = already ?? (byHand.length === 1 ? byHand[0] : null)

    if (match) {
      check(
        await supabase
          .from("accounts")
          .update({ ...balances, plaid_account_id: a.account_id, plaid_item_id: item.id })
          .eq("id", match.id)
      )
      match.plaid_item_id = item.id
      linked.set(a.account_id, { id: match.id, type: match.account_type })
    } else {
      const added = await supabase
        .from("accounts")
        .insert({
          user_id: item.user_id,
          workspace: item.workspace,
          name: a.name || a.official_name || "Account",
          account_type: type,
          institution: item.institution_name,
          last_four: a.mask,
          plaid_account_id: a.account_id,
          plaid_item_id: item.id,
          ...balances,
        })
        .select("id")
        .single()
      check(added)
      linked.set(a.account_id, { id: added.data!.id, type })
    }
  }
  return linked
}

/** Everything new since the saved cursor. If the data changes midway, Plaid wants a full restart. */
async function fetchChanges(keys: PlaidKeys, accessToken: string, start: string | null) {
  for (let attempt = 0; ; attempt++) {
    const added: PlaidTransaction[] = []
    const modified: PlaidTransaction[] = []
    const removed: string[] = []
    let cursor = start
    try {
      for (;;) {
        const page: SyncPage = await plaid<SyncPage>(keys, "/transactions/sync", {
          access_token: accessToken,
          count: 500,
          ...(cursor ? { cursor } : {}),
        })
        added.push(...page.added)
        modified.push(...page.modified)
        removed.push(...page.removed.map((r) => r.transaction_id))
        cursor = page.next_cursor || cursor
        if (!page.has_more) {
          return { added, modified, removed, cursor, notReady: page.transactions_update_status === "NOT_READY" }
        }
      }
    } catch (e) {
      const restart = e instanceof PlaidError && e.code === "TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION"
      if (!restart || attempt >= 2) throw e
    }
  }
}

type SubscriptionRow = SavedSubscription & { last_charged: string | null; created_at: string }

/** Active subscriptions, or none before the subscription_sync migration has been run. */
async function loadSubscriptions(supabase: SupabaseClient, item: PlaidItem): Promise<SubscriptionRow[]> {
  const { data } = await supabase
    .from("subscriptions")
    .select("id, name, bank_name, amount, billing_cycle, account_id, due_date, last_charged, created_at")
    .eq("user_id", item.user_id)
    .eq("workspace", item.workspace)
    .eq("is_active", true)
  return ((data ?? []) as SubscriptionRow[]).map((s) => ({ ...s, amount: Number(s.amount) }))
}

type Charge = { date: string; amount: number; description: string | null; account_id: string }

/**
 * Sets each subscription's price, card and next renewal from its newest bank
 * charge. Charges from before you added it are skipped: what you typed is newer.
 */
async function updateSubscriptions(supabase: SupabaseClient, subs: SubscriptionRow[], charges: Charge[]) {
  const changed = new Set<SubscriptionRow>()
  for (const c of [...charges].sort((a, b) => a.date.localeCompare(b.date))) {
    const sub = findSubscription(subs, c)
    if (!sub) continue
    const since = sub.last_charged ?? shiftKey(new Date(sub.created_at).toISOString().slice(0, 10), -1)
    if (c.date < since) continue
    sub.due_date = nextRenewal(sub, c.date)
    sub.amount = c.amount
    sub.account_id = c.account_id
    sub.bank_name ??= c.description
    sub.last_charged = c.date
    changed.add(sub)
  }
  for (const { id, amount, account_id, due_date, bank_name, last_charged } of changed) {
    check(await supabase.from("subscriptions").update({ amount, account_id, due_date, bank_name, last_charged }).eq("id", id))
  }
}

/**
 * Brings one bank up to date. The cursor is saved last and every write can
 * be repeated safely, so a sync that dies halfway just runs again.
 */
export async function syncItem(supabase: SupabaseClient, keys: PlaidKeys, item: PlaidItem) {
  const token = decryptSecret(item.access_token)
  const { accounts } = await plaid<{ accounts: PlaidAccount[] }>(keys, "/accounts/get", { access_token: token })
  const linked = await saveAccounts(supabase, item, accounts)
  const changes = await fetchChanges(keys, token, item.sync_cursor)
  const table = () => supabase.from("transactions")

  const subs = await loadSubscriptions(supabase, item)

  const fresh: NewRow[] = []
  const charges: Charge[] = []
  for (const t of changes.added) {
    const date = paidOn(t)
    const account = linked.get(t.account_id)
    const kind = account && date >= item.import_since ? classify(t, account.type) : null
    if (account && kind?.transaction_type === "expense") {
      charges.push({ date, amount: t.amount, description: t.merchant_name || t.name || null, account_id: account.id })
    }
    // A pending charge that cleared: keep your edits, take the final amount.
    if (t.pending_transaction_id) {
      const moved = await table()
        .update({ plaid_transaction_id: t.transaction_id, amount: Math.abs(t.amount), date })
        .eq("user_id", item.user_id)
        .eq("plaid_transaction_id", t.pending_transaction_id)
        .select("id")
      check(moved)
      if (moved.data?.length) continue
    }
    if (!account || !kind) continue
    fresh.push({
      user_id: item.user_id,
      workspace: item.workspace,
      account_id: account.id,
      plaid_transaction_id: t.transaction_id,
      date,
      amount: Math.abs(t.amount),
      description: t.merchant_name || t.name || null,
      ...kind,
    })
  }

  let added = 0
  if (fresh.length) {
    const dates = fresh.map((t) => t.date).sort()
    const byHand = await table()
      .select("id, date, amount, transaction_type, account_id, description")
      .eq("user_id", item.user_id)
      .eq("workspace", item.workspace)
      .is("plaid_transaction_id", null)
      .gte("date", shiftKey(dates[0], -5))
      .lte("date", shiftKey(dates[dates.length - 1], 5))
    check(byHand)
    let manual = (byHand.data ?? []).map((r) => ({ ...r, amount: Number(r.amount) })) as ManualRow[]

    // Saved by an earlier sync that didn't finish: skip, so they can't also
    // claim something you logged by hand.
    const known = new Set<string>()
    for (let i = 0; i < fresh.length; i += 100) {
      const ids = fresh.slice(i, i + 100).map((t) => t.plaid_transaction_id)
      const seen = await table()
        .select("plaid_transaction_id")
        .eq("user_id", item.user_id)
        .in("plaid_transaction_id", ids)
      check(seen)
      for (const r of seen.data ?? []) known.add(r.plaid_transaction_id)
    }

    const inserts: NewRow[] = []
    for (const t of fresh) {
      if (known.has(t.plaid_transaction_id)) continue
      added++
      const sub = t.transaction_type === "expense" ? findSubscription(subs, t) : null
      const mine = findManual(manual, t) ?? (sub && findLogged(manual, sub, t))
      if (!mine) {
        inserts.push(t)
        continue
      }
      manual = manual.filter((r) => r !== mine)
      check(
        await table()
          .update({ plaid_transaction_id: t.plaid_transaction_id, plaid_matched: true, account_id: t.account_id, amount: t.amount })
          .eq("id", mine.id)
      )
    }
    for (let i = 0; i < inserts.length; i += 500) {
      check(
        await table().upsert(inserts.slice(i, i + 500), {
          onConflict: "user_id,plaid_transaction_id",
          ignoreDuplicates: true,
        })
      )
    }
  }

  await updateSubscriptions(supabase, subs, charges)

  // Only the amount and date: your category, name and type edits stay.
  for (const t of changes.modified) {
    check(
      await table()
        .update({ amount: Math.abs(t.amount), date: paidOn(t) })
        .eq("user_id", item.user_id)
        .eq("plaid_transaction_id", t.transaction_id)
    )
  }

  for (let i = 0; i < changes.removed.length; i += 100) {
    const ids = changes.removed.slice(i, i + 100)
    // Dropped by the bank, but you logged it yourself: keep yours.
    check(
      await table()
        .update({ plaid_transaction_id: null, plaid_matched: false })
        .eq("user_id", item.user_id)
        .eq("plaid_matched", true)
        .in("plaid_transaction_id", ids)
    )
    check(await table().delete().eq("user_id", item.user_id).in("plaid_transaction_id", ids))
  }

  check(
    await supabase
      .from("plaid_items")
      .update({
        sync_cursor: changes.cursor,
        error_code: null,
        // Plaid is still collecting a new bank's history: don't wait an hour.
        ...(changes.notReady ? { last_synced_at: null } : {}),
      })
      .eq("id", item.id)
  )
  return { added, notReady: changes.notReady }
}

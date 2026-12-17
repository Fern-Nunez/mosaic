import { cookies } from "next/headers"
import { NextResponse } from "next/server"

import { decryptSecret } from "@/lib/crypto"
import { canUsePlaid } from "@/lib/plaid/access"
import { loadKeys, plaid, PlaidError } from "@/lib/plaid/client"
import { createClient } from "@/lib/supabase/server"

/** What the Money settings show: are keys saved, and which banks are connected. */
export async function GET() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 })
  if (!canUsePlaid(user)) return NextResponse.json({ error: "Not available." }, { status: 403 })

  const workspace = (await cookies()).get("mosaic-workspace")?.value ?? "personal"
  const [settings, items, accounts, subscriptions] = await Promise.all([
    supabase.from("user_settings").select("plaid_client_id, plaid_env").eq("user_id", user.id).maybeSingle(),
    supabase
      .from("plaid_items")
      .select("id, institution_name, last_synced_at, error_code")
      .eq("user_id", user.id)
      .eq("workspace", workspace)
      .order("created_at", { ascending: true }),
    supabase
      .from("accounts")
      .select("name, last_four, plaid_item_id")
      .eq("user_id", user.id)
      .not("plaid_item_id", "is", null),
    supabase.from("subscriptions").select("bank_name").limit(1),
  ])
  // Missing tables or columns: the migration hasn't been run.
  if (settings.error || items.error || accounts.error || subscriptions.error) return NextResponse.json({ ready: false })

  return NextResponse.json({
    ready: true,
    hasKeys: Boolean(settings.data?.plaid_client_id),
    sandbox: settings.data?.plaid_env === "sandbox",
    banks: (items.data ?? []).map((i) => ({
      id: i.id,
      name: i.institution_name ?? "Bank",
      lastSynced: i.last_synced_at,
      error: i.error_code,
      accounts: (accounts.data ?? [])
        .filter((a) => a.plaid_item_id === i.id)
        .map((a) => (a.last_four ? `${a.name} ••${a.last_four}` : a.name)),
    })),
  })
}

/** Disconnect a bank. Its accounts and transactions stay, as if logged by hand. */
export async function DELETE(request: Request) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 })
  if (!canUsePlaid(user)) return NextResponse.json({ error: "Not available." }, { status: 403 })

  const body = await request.json().catch(() => null)
  const { data: item } = await supabase
    .from("plaid_items")
    .select("id, access_token")
    .eq("user_id", user.id)
    .eq("id", String(body?.id ?? ""))
    .maybeSingle()
  if (!item) return NextResponse.json({ error: "That bank isn't connected." }, { status: 404 })

  const keys = await loadKeys(supabase, user.id)
  if (keys) {
    try {
      await plaid(keys, "/item/remove", { access_token: decryptSecret(item.access_token) })
    } catch (e) {
      // Already gone, or made with keys you've since replaced: just forget it.
      const gone = e instanceof PlaidError && ["ITEM_NOT_FOUND", "INVALID_ACCESS_TOKEN"].includes(e.code)
      if (!gone) return NextResponse.json({ error: "Couldn't reach Plaid to disconnect. Try again." }, { status: 502 })
    }
  }

  // Unlink first, so reconnecting later matches these instead of doubling them.
  const accounts = await supabase.from("accounts").select("id").eq("user_id", user.id).eq("plaid_item_id", item.id)
  if (accounts.error) return NextResponse.json({ error: accounts.error.message }, { status: 500 })
  const ids = accounts.data.map((a) => a.id)
  if (ids.length) {
    const tx = await supabase
      .from("transactions")
      .update({ plaid_transaction_id: null, plaid_matched: false })
      .eq("user_id", user.id)
      .in("account_id", ids)
    if (tx.error) return NextResponse.json({ error: tx.error.message }, { status: 500 })
    const unlinked = await supabase
      .from("accounts")
      .update({ plaid_account_id: null, plaid_item_id: null })
      .eq("user_id", user.id)
      .in("id", ids)
    if (unlinked.error) return NextResponse.json({ error: unlinked.error.message }, { status: 500 })
  }
  const { error } = await supabase.from("plaid_items").delete().eq("user_id", user.id).eq("id", item.id)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}

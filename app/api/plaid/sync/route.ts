import { NextResponse } from "next/server"

import { readPrefs } from "@/lib/app/prefs"
import { canUsePlaid } from "@/lib/plaid/access"
import { loadKeys, PlaidError } from "@/lib/plaid/client"
import { syncItem, type PlaidItem } from "@/lib/plaid/sync"
import { createClient } from "@/lib/supabase/server"

export const maxDuration = 60

const HOUR = 60 * 60 * 1000
const NOTHING = { added: 0, notReady: false, synced: 0, errors: [] }

/**
 * Brings connected banks up to date. The app calls this whenever it opens;
 * each bank is synced at most once an hour unless `force` is set. Does
 * nothing while Money is on Manual.
 */
export async function POST(request: Request) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 })
  if (!canUsePlaid(user)) return NextResponse.json({ error: "Not available." }, { status: 403 })

  const { data: settings } = await supabase
    .from("user_settings")
    .select("app_prefs")
    .eq("user_id", user.id)
    .maybeSingle()
  if (readPrefs(settings?.app_prefs).moneyMode !== "auto") return NextResponse.json(NOTHING)
  const keys = await loadKeys(supabase, user.id)
  if (!keys) return NextResponse.json(NOTHING)

  const body = await request.json().catch(() => null)
  const cutoff = new Date(Date.now() - (body?.force ? 2000 : HOUR)).toISOString()
  // Stamping the time first claims the bank, so two open tabs don't both sync it.
  const { data: items, error } = await supabase
    .from("plaid_items")
    .update({ last_synced_at: new Date().toISOString() })
    .eq("user_id", user.id)
    .or(`last_synced_at.is.null,last_synced_at.lt.${cutoff}`)
    .select("id, user_id, workspace, access_token, institution_name, import_since, sync_cursor")
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  const errors: string[] = []
  const results = await Promise.all(
    (items as PlaidItem[]).map(async (item) => {
      try {
        return await syncItem(supabase, keys, item)
      } catch (e) {
        const name = item.institution_name ?? "Your bank"
        const code = e instanceof PlaidError ? e.code : "SYNC_FAILED"
        console.error("Plaid sync failed:", code, e instanceof Error ? e.message : "")
        await supabase.from("plaid_items").update({ error_code: code }).eq("id", item.id)
        errors.push(
          code === "ITEM_LOGIN_REQUIRED"
            ? `${name} needs you to sign in again. Open Money settings.`
            : `${name} didn't sync. It'll try again later.`
        )
        return null
      }
    })
  )

  const done = results.filter((r) => r !== null)
  return NextResponse.json({
    added: done.reduce((n, r) => n + r.added, 0),
    notReady: done.some((r) => r.notReady),
    synced: done.length,
    errors,
  })
}

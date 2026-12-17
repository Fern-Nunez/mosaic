import { cookies } from "next/headers"
import { NextResponse } from "next/server"

import { dateKey, shiftKey } from "@/lib/app/dates"
import { encryptSecret } from "@/lib/crypto"
import { canUsePlaid } from "@/lib/plaid/access"
import { loadKeys, plaid, PlaidError } from "@/lib/plaid/client"
import { createClient } from "@/lib/supabase/server"

const text = (v: unknown) => (typeof v === "string" && v ? v.slice(0, 200) : null)

/**
 * Saves a bank after Plaid's window finishes. The app calls
 * /api/plaid/sync next to bring in its accounts and transactions.
 */
export async function POST(request: Request) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 })
  if (!canUsePlaid(user)) return NextResponse.json({ error: "Not available." }, { status: 403 })

  const keys = await loadKeys(supabase, user.id)
  if (!keys) return NextResponse.json({ error: "Add your Plaid keys first." }, { status: 400 })

  const body = await request.json().catch(() => null)
  const publicToken = text(body?.publicToken)
  const since = text(body?.since)
  if (!publicToken || !since || !/^\d{4}-\d{2}-\d{2}$/.test(since)) {
    return NextResponse.json({ error: "Something's missing. Try connecting again." }, { status: 400 })
  }
  const institutionId = text(body?.institutionId)
  const masks: unknown[] = Array.isArray(body?.masks) ? body.masks : []
  const workspace = (await cookies()).get("mosaic-workspace")?.value ?? "personal"

  // The same login twice would count everything twice.
  if (institutionId) {
    const { data: same } = await supabase
      .from("plaid_items")
      .select("id, accounts(last_four)")
      .eq("user_id", user.id)
      .eq("institution_id", institutionId)
    const taken = (same ?? []).flatMap((i) => i.accounts as { last_four: string | null }[]).map((a) => a.last_four)
    if (masks.some((m) => typeof m === "string" && taken.includes(m))) {
      return NextResponse.json(
        { error: "That bank is already connected. Tap it in Money settings to add more of its accounts." },
        { status: 409 }
      )
    }
  }

  try {
    const { access_token, item_id } = await plaid<{ access_token: string; item_id: string }>(
      keys,
      "/item/public_token/exchange",
      { public_token: publicToken }
    )
    const oldest = shiftKey(dateKey(new Date()), -91)
    const { data, error } = await supabase
      .from("plaid_items")
      .insert({
        user_id: user.id,
        workspace,
        plaid_item_id: item_id,
        access_token: encryptSecret(access_token),
        institution_id: institutionId,
        institution_name: text(body?.institutionName),
        import_since: since < oldest ? oldest : since,
      })
      .select("id")
      .single()
    if (error) {
      // Don't leave a live bank connection nobody can see or remove.
      await plaid(keys, "/item/remove", { access_token }).catch(() => {})
      return NextResponse.json({ error: error.message }, { status: 500 })
    }
    return NextResponse.json({ id: data.id })
  } catch (e) {
    const error = e instanceof PlaidError ? e.message : "Couldn't reach Plaid. Try again."
    return NextResponse.json({ error }, { status: 502 })
  }
}

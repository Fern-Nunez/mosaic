import { NextResponse } from "next/server"

import { decryptSecret } from "@/lib/crypto"
import { canUsePlaid } from "@/lib/plaid/access"
import { loadKeys, plaid, PlaidError } from "@/lib/plaid/client"
import { createClient } from "@/lib/supabase/server"

/**
 * A one-time token that opens Plaid's window. With `itemId` it reopens a
 * bank that's already connected, to sign in again or pick more accounts.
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
  let mode: Record<string, unknown> = { products: ["transactions"], transactions: { days_requested: 90 } }
  if (body?.itemId) {
    const { data: item } = await supabase
      .from("plaid_items")
      .select("access_token")
      .eq("user_id", user.id)
      .eq("id", String(body.itemId))
      .maybeSingle()
    if (!item) return NextResponse.json({ error: "That bank isn't connected." }, { status: 404 })
    mode = { access_token: decryptSecret(item.access_token), update: { account_selection_enabled: true } }
  }

  try {
    const { link_token } = await plaid<{ link_token: string }>(keys, "/link/token/create", {
      client_name: "Mosaic",
      language: "en",
      country_codes: ["US"],
      user: { client_user_id: user.id },
      ...mode,
    })
    return NextResponse.json({ token: link_token })
  } catch (e) {
    const error = e instanceof PlaidError ? e.message : "Couldn't reach Plaid. Try again."
    return NextResponse.json({ error }, { status: 502 })
  }
}

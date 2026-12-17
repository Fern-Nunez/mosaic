import { NextResponse } from "next/server"

import { encryptSecret } from "@/lib/crypto"
import { canUsePlaid } from "@/lib/plaid/access"
import { plaid, PlaidError, type PlaidEnv } from "@/lib/plaid/client"
import { createClient } from "@/lib/supabase/server"

/** Check the keys with Plaid, work out which environment they're for, and save them. */
export async function POST(request: Request) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 })
  if (!canUsePlaid(user)) return NextResponse.json({ error: "Not available." }, { status: 403 })

  const body = await request.json().catch(() => null)
  const clientId = typeof body?.clientId === "string" ? body.clientId.trim() : ""
  const secret = typeof body?.secret === "string" ? body.secret.trim() : ""
  if (!/^[a-z0-9]{10,64}$/i.test(clientId) || !/^[a-z0-9-]{10,128}$/i.test(secret)) {
    return NextResponse.json({ error: "Paste both the client ID and the secret from Plaid." }, { status: 400 })
  }

  let env: PlaidEnv | null = null
  for (const candidate of ["production", "sandbox"] as const) {
    try {
      await plaid({ clientId, secret, env: candidate }, "/institutions/get", {
        count: 1,
        offset: 0,
        country_codes: ["US"],
      })
      env = candidate
      break
    } catch (e) {
      if (!(e instanceof PlaidError)) {
        return NextResponse.json({ error: "Couldn't reach Plaid. Try again." }, { status: 502 })
      }
      if (e.code !== "INVALID_API_KEYS") return NextResponse.json({ error: e.message }, { status: 400 })
    }
  }
  if (!env) {
    return NextResponse.json({ error: "Plaid didn't accept those keys. Check for a missing character." }, { status: 400 })
  }

  const { error } = await supabase.from("user_settings").upsert(
    {
      user_id: user.id,
      plaid_client_id: clientId,
      plaid_secret: encryptSecret(secret),
      plaid_env: env,
    },
    { onConflict: "user_id" }
  )
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}

import "server-only"

import type { SupabaseClient } from "@supabase/supabase-js"

import { decryptSecret } from "@/lib/crypto"

export type PlaidEnv = "production" | "sandbox"
export type PlaidKeys = { clientId: string; secret: string; env: PlaidEnv }

export class PlaidError extends Error {
  code: string
  constructor(code: string, message: string) {
    super(message)
    this.code = code
  }
}

export async function plaid<T>(keys: PlaidKeys, path: string, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(`https://${keys.env}.plaid.com${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "PLAID-CLIENT-ID": keys.clientId,
      "PLAID-SECRET": keys.secret,
    },
    body: JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(30_000),
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new PlaidError(
      json.error_code ?? "UNKNOWN",
      json.display_message || json.error_message || "Plaid didn't respond. Try again."
    )
  }
  return json as T
}

/** The signed-in user's saved keys, or null when they haven't added any. */
export async function loadKeys(supabase: SupabaseClient, userId: string): Promise<PlaidKeys | null> {
  const { data } = await supabase
    .from("user_settings")
    .select("plaid_client_id, plaid_secret, plaid_env")
    .eq("user_id", userId)
    .maybeSingle()
  if (!data?.plaid_client_id || !data.plaid_secret) return null
  return {
    clientId: data.plaid_client_id,
    secret: decryptSecret(data.plaid_secret),
    env: data.plaid_env === "sandbox" ? "sandbox" : "production",
  }
}

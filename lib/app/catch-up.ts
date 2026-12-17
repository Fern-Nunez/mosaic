import "server-only"

import type { SupabaseClient } from "@supabase/supabase-js"

/**
 * Moves past renewal dates forward and logs those charges (see the
 * subscription_sync migration). Run before reading transactions or
 * subscriptions. Before that migration exists this does nothing.
 */
export async function catchUpSubscriptions(supabase: SupabaseClient) {
  await supabase.rpc("catch_up_subscriptions")
}

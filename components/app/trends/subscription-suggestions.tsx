"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { X } from "lucide-react"

import { usePrefs } from "@/components/app/prefs-context"
import { Panel } from "@/components/app/trends/detail-parts"
import { useWorkspace } from "@/components/dashboard/workspace-context"
import { keyToDate } from "@/lib/app/dates"
import { usdCents } from "@/lib/app/metrics"
import { savePrefs } from "@/lib/app/save-prefs"
import type { SubscriptionSuggestion } from "@/lib/app/subscriptions"
import type { TrendData } from "@/lib/app/trend-data"
import { createClient } from "@/lib/supabase/client"

const short = (key: string) => keyToDate(key).toLocaleDateString("en-US", { month: "short", day: "numeric" })

/** Charges from your bank that repeat: add them as subscriptions or wave them off. */
export function SubscriptionSuggestions({
  suggestions,
  accounts,
}: {
  suggestions: SubscriptionSuggestion[]
  accounts: TrendData["accounts"]
}) {
  const router = useRouter()
  const { prefs, userId } = usePrefs()
  const { active } = useWorkspace()
  // Handled just now, before the page reloads its data.
  const [done, setDone] = React.useState<string[]>([])
  // Keep the ones dismissed just now too: prefs may not have reloaded yet.
  const dismissed = React.useRef<string[]>([])
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const idOf = (s: SubscriptionSuggestion) => `${s.id}|${s.account_id ?? ""}`
  const shown = suggestions.filter((s) => !done.includes(idOf(s)))
  if (shown.length === 0) return null

  async function finish(s: SubscriptionSuggestion, save: () => Promise<string | null>) {
    setBusy(true)
    setError(null)
    const err = await save()
    setBusy(false)
    if (err) return setError(err)
    setDone((d) => [...d, idOf(s)])
    router.refresh()
  }

  const add = (s: SubscriptionSuggestion) =>
    finish(s, async () => {
      const { error: err } = await createClient().from("subscriptions").insert({
        name: s.name,
        bank_name: s.name,
        amount: s.amount,
        billing_cycle: s.billing_cycle,
        account_id: s.account_id,
        category: s.category,
        due_date: s.due_date,
        workspace: active.id,
        is_active: true,
      })
      return err?.message ?? null
    })

  const dismiss = (s: SubscriptionSuggestion) =>
    finish(s, async () => {
      const next = [...new Set([...(prefs.dismissedSubscriptions ?? []), ...dismissed.current, s.id])]
      const err = await savePrefs(userId, { dismissedSubscriptions: next })
      if (!err) dismissed.current.push(s.id)
      return err
    })

  return (
    <Panel title="Are these subscriptions?" subtitle="Charges from your bank that keep repeating">
      <ul className="-my-2">
        {shown.map((s) => {
          const account = accounts.find((a) => a.id === s.account_id)
          return (
            <li key={idOf(s)} className="flex items-center gap-3 border-t border-black/[0.07] py-3 first:border-t-0 dark:border-white/[0.08]">
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] text-neutral-900 dark:text-neutral-100">{s.name}</p>
                <p className="truncate text-xs text-neutral-500 dark:text-neutral-400">
                  {usdCents.format(s.amount)} {s.billing_cycle}
                </p>
                <p className="truncate text-xs text-neutral-500 dark:text-neutral-400">
                  Next {short(s.due_date)}
                  {account && ` · ${account.last_four ? `••${account.last_four}` : account.name}`}
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                aria-label={`Add ${s.name}`}
                onClick={() => add(s)}
                className="chip h-9 shrink-0 cursor-pointer rounded-full px-4 text-sm text-neutral-700 transition-transform active:scale-[0.98] disabled:opacity-50 dark:text-neutral-300"
              >
                Add
              </button>
              <button
                type="button"
                disabled={busy}
                aria-label={`${s.name} isn't a subscription`}
                onClick={() => dismiss(s)}
                className="-mr-2 flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-neutral-500 active:bg-neutral-50 disabled:opacity-50 dark:text-neutral-400 dark:active:bg-neutral-800"
              >
                <X className="size-4" />
              </button>
            </li>
          )
        })}
      </ul>
      {error && (
        <p role="alert" className="text-sm text-[#E5534B]">
          {error}
        </p>
      )}
    </Panel>
  )
}

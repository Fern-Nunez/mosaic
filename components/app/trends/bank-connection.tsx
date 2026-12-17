"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { Landmark, Plus } from "lucide-react"

import { ErrorText, FieldGroup, Segmented, TextInput } from "@/components/app/log/fields"
import { usePlaid } from "@/components/app/plaid-provider"
import { dateKey, shiftKey } from "@/lib/app/dates"
import type { AppPrefs } from "@/lib/app/prefs"
import { savePrefs } from "@/lib/app/save-prefs"
import { cn } from "@/lib/utils"

type Bank = { id: string; name: string; lastSynced: string | null; error: string | null; accounts: string[] }
type Info = { ready: false } | { ready: true; hasKeys: boolean; sandbox: boolean; banks: Bank[] }

const pill =
  "chip flex h-11 w-full cursor-pointer items-center justify-center gap-1.5 rounded-full text-[15px] text-neutral-900 transition-transform active:scale-[0.98] disabled:opacity-50 dark:text-neutral-100"
const note = "text-sm text-neutral-500 dark:text-neutral-400"

async function fetchInfo(): Promise<Info> {
  const res = await fetch("/api/plaid", { cache: "no-store" })
  if (!res.ok) throw new Error()
  return res.json()
}

function syncedLabel(iso: string | null) {
  if (!iso) return "Not synced yet"
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60_000)
  if (minutes < 2) return "Synced just now"
  if (minutes < 60) return `Synced ${minutes} min ago`
  if (minutes < 60 * 24) return `Synced ${Math.round(minutes / 60)} hr ago`
  return `Synced ${new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" })}`
}

/**
 * Manual or Automatic at the top of Money settings. Manual is the default;
 * Automatic shows your connected banks and lets you add more with Plaid.
 */
export function BankConnection({ prefs, userId, close }: { prefs: AppPrefs; userId: string; close: () => void }) {
  const router = useRouter()
  const { connect, syncNow } = usePlaid()
  const [mode, setMode] = React.useState<"manual" | "auto">(prefs.moneyMode ?? "manual")
  const [info, setInfo] = React.useState<Info | null>(null)
  const [editKeys, setEditKeys] = React.useState(false)
  const [since, setSince] = React.useState<"0" | "30" | "90">("0")
  const [openBank, setOpenBank] = React.useState<string | null>(null)
  const [confirming, setConfirming] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  const load = React.useCallback(
    () => fetchInfo().then(setInfo, () => setError("Couldn't load your connected banks. Close this and try again.")),
    []
  )
  React.useEffect(() => {
    if (mode === "auto") load()
  }, [mode, load])

  async function pick(next: "manual" | "auto") {
    if (next === mode) return
    setMode(next)
    setError(null)
    const err = await savePrefs(userId, { moneyMode: next })
    if (err) {
      setMode(mode)
      return setError(err)
    }
    router.refresh()
  }

  async function disconnect(id: string) {
    if (!confirming) return setConfirming(true)
    setBusy(true)
    setError(null)
    const res = await fetch("/api/plaid", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    }).catch(() => null)
    const json = await res?.json().catch(() => null)
    setBusy(false)
    setConfirming(false)
    if (!res?.ok) return setError(json?.error ?? "Couldn't disconnect. Try again.")
    setOpenBank(null)
    await load()
    router.refresh()
  }

  const showKeys = info?.ready && (!info.hasKeys || editKeys)

  return (
    <section className="mb-6 flex flex-col gap-4 border-b border-black/[0.07] pb-6 dark:border-white/[0.08]">
      <FieldGroup label="How money gets in">
        <Segmented
          options={[
            { value: "manual", label: "Manual" },
            { value: "auto", label: "Automatic" },
          ] as const}
          value={mode}
          onChange={pick}
        />
      </FieldGroup>

      {mode === "manual" ? (
        <p className={note}>You log everything yourself. Automatic pulls it in from your bank and cards with Plaid.</p>
      ) : (
        <>
          {!info && !error && <p className={note}>Loading…</p>}
          {info && !info.ready && (
            <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
              Run 20261215_plaid.sql, then 20261216_subscription_sync.sql (in supabase/migrations) in Supabase first, then reopen this.
            </p>
          )}

          {showKeys && (
            <PlaidKeysForm
              onSaved={() => {
                setEditKeys(false)
                load()
              }}
            />
          )}

          {info?.ready && info.hasKeys && !editKeys && (
            <>
              {info.sandbox && (
                <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                  These are sandbox keys, so only Plaid&apos;s pretend banks work. Use your production secret for real ones.
                </p>
              )}

              {info.banks.length > 0 && (
                <ul className="flex flex-col gap-2">
                  {info.banks.map((b) => {
                    const open = openBank === b.id
                    const signIn = b.error === "ITEM_LOGIN_REQUIRED"
                    return (
                      <li key={b.id} className="rounded-2xl bg-neutral-100 dark:bg-white/[0.04]">
                        <button
                          type="button"
                          aria-expanded={open}
                          onClick={() => {
                            setOpenBank(open ? null : b.id)
                            setConfirming(false)
                          }}
                          className="flex min-h-14 w-full cursor-pointer items-center gap-3 px-4 py-3 text-left"
                        >
                          <Landmark className="size-5 shrink-0 text-neutral-500 dark:text-neutral-400" />
                          <span className="flex min-w-0 flex-1 flex-col">
                            <span className="truncate text-[15px] font-medium">{b.name}</span>
                            <span className={cn("text-xs", b.error ? "text-[#E5534B]" : "text-neutral-500 dark:text-neutral-400")}>
                              {signIn ? "Needs you to sign in again" : b.error ? "Last sync didn't work" : syncedLabel(b.lastSynced)}
                            </span>
                          </span>
                          <span className="shrink-0 text-sm text-neutral-500 dark:text-neutral-400">{open ? "Close" : "Manage"}</span>
                        </button>
                        {open && (
                          <div className="flex flex-col gap-3 px-4 pb-4">
                            {b.accounts.length > 0 && <p className={note}>{b.accounts.join(", ")}</p>}
                            <div className="flex gap-2">
                              <button
                                type="button"
                                className={pill}
                                onClick={() => {
                                  close()
                                  connect({ itemId: b.id })
                                }}
                              >
                                {signIn ? "Sign in again" : "Change accounts"}
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => disconnect(b.id)}
                                className={cn(pill, confirming ? "bg-red-600 text-white dark:text-white" : "text-red-600 dark:text-red-400")}
                              >
                                {busy ? "Removing…" : confirming ? "Tap to confirm" : "Disconnect"}
                              </button>
                            </div>
                            <p className="text-xs text-neutral-500 dark:text-neutral-400">
                              Disconnecting keeps the accounts and transactions already here.
                            </p>
                          </div>
                        )}
                      </li>
                    )
                  })}
                </ul>
              )}

              <FieldGroup label="Bring in transactions from">
                <Segmented
                  options={[
                    { value: "0", label: "Today on" },
                    { value: "30", label: "30 days" },
                    { value: "90", label: "90 days" },
                  ] as const}
                  value={since}
                  onChange={setSince}
                />
              </FieldGroup>
              <button
                type="button"
                className={pill}
                onClick={() => {
                  close()
                  connect({ since: shiftKey(dateKey(new Date()), -Number(since)) })
                }}
              >
                <Plus className="size-4" />
                {info.banks.length ? "Connect another account" : "Connect an account"}
              </button>
              <p className={note}>
                Syncs when you open Mosaic. Something you already logged is matched by amount and date, not added twice.
              </p>
              <div className="flex justify-between">
                {info.banks.length > 0 ? (
                  <button
                    type="button"
                    className="h-9 cursor-pointer text-sm text-[#318E63]"
                    onClick={() => {
                      close()
                      syncNow()
                    }}
                  >
                    Sync now
                  </button>
                ) : (
                  <span />
                )}
                <button type="button" className={cn("h-9 cursor-pointer", note)} onClick={() => setEditKeys(true)}>
                  Change Plaid keys
                </button>
              </div>
            </>
          )}
        </>
      )}
      <ErrorText>{error}</ErrorText>
    </section>
  )
}

/** One-time setup: your own Plaid keys, stored encrypted like the OpenAI key. */
function PlaidKeysForm({ onSaved }: { onSaved: () => void }) {
  const [clientId, setClientId] = React.useState("")
  const [secret, setSecret] = React.useState("")
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    const res = await fetch("/api/plaid/keys", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clientId, secret }),
    }).catch(() => null)
    const json = await res?.json().catch(() => null)
    setBusy(false)
    if (!res?.ok) return setError(json?.error ?? "Couldn't save. Try again.")
    onSaved()
  }

  const plain = { autoComplete: "off", autoCapitalize: "off", autoCorrect: "off", spellCheck: false }
  return (
    <form onSubmit={save} className="flex flex-col gap-3">
      <p className={note}>
        One-time setup: paste your Plaid client ID and production secret from{" "}
        <a href="https://dashboard.plaid.com/developers/keys" target="_blank" rel="noreferrer" className="text-[#318E63] underline">
          dashboard.plaid.com
        </a>
        . The secret is stored encrypted and never shown again.
      </p>
      <TextInput {...plain} value={clientId} onChange={(e) => setClientId(e.target.value)} placeholder="Client ID" aria-label="Plaid client ID" />
      <TextInput
        {...plain}
        type="password"
        value={secret}
        onChange={(e) => setSecret(e.target.value)}
        placeholder="Secret"
        aria-label="Plaid secret"
      />
      <ErrorText>{error}</ErrorText>
      <button type="submit" disabled={busy || !clientId.trim() || !secret.trim()} className={pill}>
        {busy ? "Checking with Plaid…" : "Save keys"}
      </button>
    </form>
  )
}

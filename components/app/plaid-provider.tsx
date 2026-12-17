"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { X } from "lucide-react"

import { usePrefs } from "@/components/app/prefs-context"

type LinkMetadata = {
  institution: { name: string; institution_id: string } | null
  accounts: { mask: string | null }[]
}
type LinkHandler = { open: () => void; destroy: () => void }
type PlaidGlobal = {
  create: (options: {
    token: string
    onSuccess: (publicToken: string, metadata: LinkMetadata) => void
    onExit: (error: { display_message?: string | null; error_message?: string } | null) => void
  }) => LinkHandler
}

// Plaid requires loading this from their site rather than bundling it.
const SCRIPT = "https://cdn.plaid.com/link/v2/stable/link-initialize.js"

const getPlaid = () => (window as unknown as { Plaid?: PlaidGlobal }).Plaid

function loadPlaid(): Promise<PlaidGlobal> {
  const loaded = getPlaid()
  if (loaded) return Promise.resolve(loaded)
  return new Promise((resolve, reject) => {
    const script = document.createElement("script")
    const fail = () => {
      script.remove()
      reject(new Error("Couldn't load Plaid. Check your connection or ad blocker."))
    }
    script.src = SCRIPT
    script.onload = () => {
      const plaid = getPlaid()
      if (plaid) resolve(plaid)
      else fail()
    }
    script.onerror = fail
    document.head.appendChild(script)
  })
}

async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(json.error ?? "Something went wrong. Try again.")
  return json as T
}

type SyncResult = { added: number; notReady: boolean; synced: number; errors: string[] }
type Notice = { text: string; kind: "busy" | "done" | "error" }

type PlaidValue = {
  /** Whether this person can use Automatic at all (lib/plaid/access.ts). */
  available: boolean
  /** Open Plaid's window: a new bank, or (with `itemId`) one already connected. */
  connect: (options: { since: string } | { itemId: string }) => void
  syncNow: () => void
}

const PlaidContext = React.createContext<PlaidValue>({ available: false, connect: () => {}, syncNow: () => {} })

export const usePlaid = () => React.useContext(PlaidContext)

const message = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong. Try again.")
const CHECK_EVERY = 10 * 60 * 1000

/**
 * Keeps connected banks up to date while Money is on Automatic, and runs
 * Plaid's window. Lives in the layout, not the settings sheet: the sheet has
 * to close first or it would keep taking focus from Plaid's window.
 */
export function PlaidProvider({ available, children }: { available: boolean; children: React.ReactNode }) {
  const router = useRouter()
  const auto = usePrefs().prefs.moneyMode === "auto" && available
  const [notice, setNotice] = React.useState<Notice | null>(null)
  const lastCheck = React.useRef(0)

  // Quietly on open, and again when you come back to the app later. The
  // server skips banks it synced in the last hour.
  React.useEffect(() => {
    if (!auto) return
    async function check() {
      if (document.visibilityState !== "visible" || Date.now() - lastCheck.current < CHECK_EVERY) return
      lastCheck.current = Date.now()
      try {
        const result = await post<SyncResult>("/api/plaid/sync", {})
        if (result.errors.length) setNotice({ kind: "error", text: result.errors.join(" ") })
        if (result.synced) router.refresh()
      } catch {
        // Offline or signed out; the next check tries again.
      }
    }
    check()
    document.addEventListener("visibilitychange", check)
    return () => document.removeEventListener("visibilitychange", check)
  }, [auto, router])

  React.useEffect(() => {
    if (notice?.kind !== "done") return
    const id = window.setTimeout(() => setNotice(null), 5000)
    return () => window.clearTimeout(id)
  }, [notice])

  const value = React.useMemo<PlaidValue>(() => {
    async function sync() {
      lastCheck.current = Date.now()
      let added = 0
      // A new bank can need a few seconds before its transactions are ready.
      for (let attempt = 0; attempt < 5; attempt++) {
        const result = await post<SyncResult>("/api/plaid/sync", { force: true })
        added += result.added
        router.refresh()
        if (result.errors.length) return setNotice({ kind: "error", text: result.errors.join(" ") })
        if (!result.notReady) break
        await new Promise((r) => window.setTimeout(r, 4000))
      }
      setNotice({
        kind: "done",
        text: added ? `${added} new transaction${added === 1 ? "" : "s"} added.` : "Accounts are up to date.",
      })
    }

    async function connect(options: { since: string } | { itemId: string }) {
      setNotice({ kind: "busy", text: "Opening Plaid…" })
      try {
        const [plaid, { token }] = await Promise.all([loadPlaid(), post<{ token: string }>("/api/plaid/link-token", options)])
        const handler = plaid.create({
          token,
          onSuccess: async (publicToken, metadata) => {
            handler.destroy()
            setNotice({ kind: "busy", text: `Adding ${metadata.institution?.name ?? "your bank"}…` })
            try {
              // Reopened banks keep the access they already have.
              if ("since" in options) {
                await post("/api/plaid/connect", {
                  publicToken,
                  since: options.since,
                  institutionId: metadata.institution?.institution_id,
                  institutionName: metadata.institution?.name,
                  masks: metadata.accounts.map((a) => a.mask),
                })
              }
              await sync()
            } catch (e) {
              setNotice({ kind: "error", text: message(e) })
            }
          },
          onExit: (error) => {
            handler.destroy()
            setNotice(
              error ? { kind: "error", text: error.display_message || error.error_message || "Plaid closed early. Try again." } : null
            )
          },
        })
        setNotice(null)
        handler.open()
      } catch (e) {
        setNotice({ kind: "error", text: message(e) })
      }
    }

    function syncNow() {
      setNotice({ kind: "busy", text: "Syncing your accounts…" })
      sync().catch((e) => setNotice({ kind: "error", text: message(e) }))
    }

    return { available, connect, syncNow }
  }, [available, router])

  return (
    <PlaidContext.Provider value={value}>
      {children}
      {notice && (
        <div
          role={notice.kind === "error" ? "alert" : "status"}
          className="fixed inset-x-0 z-40 mx-auto flex w-[calc(100%-3rem)] max-w-[392px] items-center gap-3 rounded-2xl bg-white px-4 py-3 text-sm text-neutral-900 shadow-lg dark:bg-neutral-800 dark:text-neutral-100"
          style={{ top: "max(16px, calc(env(safe-area-inset-top) + 8px))" }}
        >
          <span className="min-w-0 flex-1">{notice.text}</span>
          {notice.kind !== "busy" && (
            <button
              type="button"
              onClick={() => setNotice(null)}
              aria-label="Dismiss"
              className="-m-2 flex size-9 shrink-0 cursor-pointer items-center justify-center text-neutral-500 dark:text-neutral-400"
            >
              <X className="size-4" />
            </button>
          )}
        </div>
      )}
    </PlaidContext.Provider>
  )
}

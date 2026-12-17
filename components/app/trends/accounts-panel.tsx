"use client"

import * as React from "react"
import Image from "next/image"
import { useRouter } from "next/navigation"
import { ChevronDown, Nfc, Plus } from "lucide-react"

import { usePlaid } from "@/components/app/plaid-provider"
import { usePrefs } from "@/components/app/prefs-context"
import { CardActions } from "@/components/app/trends/card-actions"
import { Panel } from "@/components/app/trends/detail-parts"
import { SubscriptionEditor, type SubscriptionTarget } from "@/components/app/trends/subscription-editor"
import { artSrc, cardArt } from "@/lib/app/card-art"
import { daysBetween, keyToDate } from "@/lib/app/dates"
import { usd, usdCents } from "@/lib/app/metrics"
import { savePrefs } from "@/lib/app/save-prefs"
import type { TrendData } from "@/lib/app/trend-data"
import { cn } from "@/lib/utils"

type Account = TrendData["accounts"][number]
type Subscription = TrendData["subscriptions"][number]

/** Card faces, picked by position so neighbors never match. */
const FACES = [
  ["#23272E", "#4B525E"],
  ["#1F4E3D", "#2FA36B"],
  ["#2D4A66", "#3FA2E8"],
  ["#5B3A6B", "#B068E0"],
  ["#6E3F31", "#EE6C4D"],
  ["#6B5626", "#F2B33D"],
]

const TYPE_LABEL: Record<string, string> = {
  credit_card: "Credit",
  checking: "Checking",
  savings: "Savings",
  debit: "Debit",
  cash: "Cash",
  investment: "Investing",
}

const CYCLE_SHORT: Record<string, string> = { weekly: "wk", monthly: "mo", quarterly: "qtr", yearly: "yr" }
const PER_MONTH: Record<string, number> = { weekly: 4.345, monthly: 1, quarterly: 1 / 3, yearly: 1 / 12 }

const DUE_SOON_DAYS = 3

/**
 * payment_due_date is whatever date was entered; card payments repeat
 * monthly, so use its day of the month and return the next one from today.
 * Short months clamp (a due day of 31 lands on Nov 30).
 */
function nextMonthlyDue(iso: string, today: string): string {
  const day = Number(iso.split("-")[2])
  const t = keyToDate(today)
  for (let offset = 0; offset < 2; offset++) {
    const y = t.getFullYear()
    const m = t.getMonth() + offset
    const last = new Date(y, m + 1, 0).getDate()
    const c = new Date(y, m, Math.min(day, last))
    const key = `${c.getFullYear()}-${String(c.getMonth() + 1).padStart(2, "0")}-${String(c.getDate()).padStart(2, "0")}`
    if (key >= today) return key
  }
  return iso
}

const daysUntil = (today: string, key: string) => daysBetween(today, key) - 1
const short = (key: string) => keyToDate(key).toLocaleDateString("en-US", { month: "short", day: "numeric" })
function inDays(n: number) {
  if (n < 0) return `${-n} day${n === -1 ? "" : "s"} ago`
  if (n === 0) return "today"
  if (n === 1) return "tomorrow"
  return `in ${n} days`
}

/** Swipeable cards; under the one in view, when it's due and what's billed to it. */
export function AccountsPanel({ accounts: all, subscriptions, today }: { accounts: Account[]; subscriptions: Subscription[]; today: string }) {
  const [active, setActive] = React.useState(0)
  const [editing, setEditing] = React.useState<SubscriptionTarget | null>(null)
  // The tapped card. It stays set while the screen fades out.
  const [tapped, setTapped] = React.useState<{ account: Account; face: string[] } | null>(null)
  const [actionsOpen, setActionsOpen] = React.useState(false)
  // Pictures picked just now, shown before the save comes back around.
  const { prefs, userId } = usePrefs()
  const plaid = usePlaid()
  const router = useRouter()
  const [picked, setPicked] = React.useState<Record<string, string>>({})
  const pictures = { ...prefs.cardArt, ...picked }
  // Same for accounts hidden or shown just now.
  const [hiddenNow, setHiddenNow] = React.useState<string[] | null>(null)
  const [showHidden, setShowHidden] = React.useState(false)
  const hidden = hiddenNow ?? prefs.hiddenAccounts ?? []
  const accounts = all.filter((a) => !hidden.includes(a.id))
  const hiddenAccounts = all.filter((a) => hidden.includes(a.id))
  const [hideError, setHideError] = React.useState<string | null>(null)
  // By place in the full list, so hiding one doesn't recolor the rest.
  const faceOf = (a: Account) => FACES[all.indexOf(a) % FACES.length]
  const track = React.useRef<HTMLDivElement>(null)

  const onScroll = () => {
    const el = track.current
    if (!el || !el.firstElementChild) return
    const step = (el.firstElementChild as HTMLElement).offsetWidth + 12
    setActive(Math.max(0, Math.min(accounts.length - 1, Math.round(el.scrollLeft / step))))
  }
  async function pickArt(id: string, art: string): Promise<string | null> {
    const before = picked
    setPicked({ ...picked, [id]: art })
    const err = await savePrefs(userId, { cardArt: { ...pictures, [id]: art } })
    if (err) setPicked(before)
    else router.refresh()
    return err
  }
  async function saveHidden(next: string[]): Promise<string | null> {
    const before = hiddenNow
    setHiddenNow(next)
    const err = await savePrefs(userId, { hiddenAccounts: next })
    if (err) setHiddenNow(before)
    else router.refresh()
    return err
  }
  async function unhide(id: string) {
    setHideError(await saveHidden(hidden.filter((h) => h !== id)))
  }
  const goTo = (i: number) => {
    const card = track.current?.children[i] as HTMLElement | undefined
    card?.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" })
  }

  if (all.length === 0) {
    return (
      <Panel title="Accounts">
        <p className="text-sm text-neutral-500 dark:text-neutral-400">
          {plaid.available
            ? "No cards or accounts yet. Connect them with Plaid from the settings button at the top right, or add them by hand on the old dashboard's Money page."
            : "No cards or accounts yet. Add them on the old dashboard's Money page."}
        </p>
      </Panel>
    )
  }

  // Outside the early return below, so the screen can fade out after hiding the last card.
  const actions = tapped && (
    <CardActions
      account={tapped.account}
      subscriptionCount={subscriptions.filter((s) => s.account_id === tapped.account.id).length}
      open={actionsOpen}
      onClose={() => setActionsOpen(false)}
      face={tapped.face}
      art={cardArt(tapped.account, pictures[tapped.account.id])}
      onPickArt={(art) => pickArt(tapped.account.id, art)}
      onHide={() => saveHidden([...hidden, tapped.account.id])}
    >
      <CardFace account={tapped.account} face={tapped.face} art={cardArt(tapped.account, pictures[tapped.account.id])} onDark />
    </CardActions>
  )
  const hiddenList = hiddenAccounts.length > 0 && (
    <div>
      <button
        type="button"
        aria-expanded={showHidden}
        onClick={() => setShowHidden(!showHidden)}
        className="-mx-2 flex min-h-11 w-[calc(100%+1rem)] cursor-pointer items-center justify-between rounded-xl px-2 text-sm text-neutral-500 dark:text-neutral-400"
      >
        {hiddenAccounts.length} hidden
        <ChevronDown className={cn("size-4 transition-transform", showHidden && "rotate-180")} />
      </button>
      {showHidden && (
        <ul>
          {hiddenAccounts.map((a) => (
            <li key={a.id} className="flex min-h-12 items-center gap-3 border-t border-black/[0.07] dark:border-white/[0.08]">
              <p className="min-w-0 flex-1 truncate text-[15px] text-neutral-900 dark:text-neutral-100">
                {a.name}
                {a.last_four && <span className="text-neutral-500 dark:text-neutral-400"> ••{a.last_four}</span>}
              </p>
              <button
                type="button"
                aria-label={`Show ${a.name} again`}
                onClick={() => unhide(a.id)}
                className="chip h-9 shrink-0 cursor-pointer rounded-full px-4 text-sm text-neutral-700 transition-transform active:scale-[0.98] dark:text-neutral-300"
              >
                Show
              </button>
            </li>
          ))}
        </ul>
      )}
      {hideError && (
        <p role="alert" className="mt-1 text-sm text-[#E5534B]">
          {hideError}
        </p>
      )}
    </div>
  )

  if (accounts.length === 0) {
    return (
      <Panel title="Accounts">
        {hiddenList}
        {actions}
      </Panel>
    )
  }

  const account = accounts[Math.min(active, accounts.length - 1)]
  const subs = subscriptions.filter((s) => s.account_id === account.id)
  const monthly = subs.reduce((t, s) => t + s.amount * (PER_MONTH[s.billing_cycle] ?? 1), 0)
  const due = account.payment_due_date ? nextMonthlyDue(account.payment_due_date, today) : null
  const dueIn = due ? daysUntil(today, due) : null
  const isCredit = account.account_type === "credit_card"
  const used = isCredit && account.credit_limit ? account.credit_used / account.credit_limit : null
  // Checking and savings have nothing due; show what's in them once a bank tells us.
  const showBalance = !isCredit && account.current_balance !== null

  return (
    <Panel title="Accounts" subtitle={accounts.length > 1 ? `${accounts.length} accounts` : undefined}>
      {/* Bleeds to the panel edges so the next card peeks in. */}
      <div
        ref={track}
        onScroll={onScroll}
        className="-mx-5 flex items-start snap-x snap-mandatory gap-3 overflow-x-auto scroll-px-5 px-5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {accounts.map((a) => (
          <button
            key={a.id}
            type="button"
            aria-label={`${a.name} options`}
            onClick={() => {
              setTapped({ account: a, face: faceOf(a) })
              setActionsOpen(true)
            }}
            className={cn(
              "shrink-0 cursor-pointer snap-center rounded-2xl text-left transition-transform active:scale-[0.98]",
              accounts.length === 1 ? "w-full" : "w-[84%]"
            )}
          >
            <CardFace account={a} face={faceOf(a)} art={cardArt(a, pictures[a.id])} />
          </button>
        ))}
      </div>

      {actions}

      {accounts.length > 1 && (
        <div className="-mt-1 flex justify-center gap-1.5">
          {accounts.map((a, i) => (
            <button
              key={a.id}
              type="button"
              aria-label={`Show ${a.name}`}
              aria-current={i === active}
              onClick={() => goTo(i)}
              className={cn(
                "h-1.5 cursor-pointer rounded-full transition-all",
                i === active ? "w-4 bg-neutral-800 dark:bg-neutral-200" : "w-1.5 bg-neutral-300 dark:bg-neutral-700"
              )}
            />
          ))}
        </div>
      )}

      {/* When it's due, and how much of the limit is used. */}
      <div className="grid grid-cols-2 gap-2">
        <div className="chip rounded-xl px-3 py-2.5">
          <p className="text-xs text-neutral-500 dark:text-neutral-400">{showBalance ? "Balance" : "Payment due"}</p>
          {showBalance ? (
            <p className="text-[15px] font-medium tabular-nums text-neutral-900 dark:text-neutral-100">
              {usdCents.format(account.current_balance!)}
            </p>
          ) : due && dueIn !== null ? (
            <>
              <p className="text-[15px] font-medium text-neutral-900 dark:text-neutral-100">{short(due)}</p>
              <p className={cn("text-xs", dueIn <= DUE_SOON_DAYS ? "text-[#E5534B]" : "text-neutral-500 dark:text-neutral-400")}>
                {inDays(dueIn)}
              </p>
            </>
          ) : (
            <p className="text-[15px] font-medium text-neutral-400 dark:text-neutral-500">None set</p>
          )}
        </div>
        <div className="chip rounded-xl px-3 py-2.5">
          <p className="text-xs text-neutral-500 dark:text-neutral-400">{isCredit ? "Balance" : "Subscriptions"}</p>
          {isCredit ? (
            <>
              <p className="text-[15px] font-medium tabular-nums text-neutral-900 dark:text-neutral-100">{usdCents.format(account.credit_used)}</p>
              {used !== null ? (
                <div className="mt-1.5 flex items-center gap-2">
                  <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-black/[0.07] dark:bg-white/10">
                    <span
                      className={cn("block h-full rounded-full", used <= 0.7 && "bar-fill")}
                      style={{ width: `${Math.min(used, 1) * 100}%`, backgroundColor: used > 0.7 ? "#E5534B" : undefined }}
                    />
                  </span>
                  <span className="text-xs tabular-nums text-neutral-500 dark:text-neutral-400">of {usd.format(account.credit_limit!)}</span>
                </div>
              ) : (
                <p className="text-xs text-neutral-500 dark:text-neutral-400">No limit set</p>
              )}
            </>
          ) : (
            <>
              <p className="text-[15px] font-medium tabular-nums text-neutral-900 dark:text-neutral-100">{usdCents.format(monthly)}</p>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">a month</p>
            </>
          )}
        </div>
      </div>

      {/* Subscriptions billed to this card. */}
      <div>
        <SubscriptionEditor target={editing} accounts={all} today={today} onClose={() => setEditing(null)} />
        <div className="flex items-baseline justify-between gap-2">
          <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
            Subscriptions on this {isCredit || account.account_type === "debit" ? "card" : "account"}
          </p>
          {subs.length > 0 && <p className="shrink-0 text-sm tabular-nums text-neutral-500 dark:text-neutral-400">{usdCents.format(monthly)}/mo</p>}
        </div>
        {subs.length === 0 ? (
          <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">Nothing billed here.</p>
        ) : (
          <ul className="mt-1">
            {subs.map((s) => {
              const n = s.due_date ? daysUntil(today, s.due_date) : null
              return (
                <li key={s.id} className="border-t border-black/[0.07] dark:border-white/[0.08] first:border-t-0">
                  <button
                    type="button"
                    onClick={() => setEditing({ mode: "edit", subscription: s })}
                    className="-mx-2 flex min-h-12 w-[calc(100%+1rem)] cursor-pointer items-center gap-3 rounded-xl px-2 py-2 text-left active:bg-neutral-50 dark:active:bg-neutral-800"
                  >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] text-neutral-900 dark:text-neutral-100">{s.name}</p>
                    <p className={cn("text-xs", n !== null && n <= DUE_SOON_DAYS ? "text-[#E5534B]" : "text-neutral-500 dark:text-neutral-400")}>
                      {s.due_date && n !== null ? `Renews ${short(s.due_date)} · ${inDays(n)}` : "No renewal date"}
                    </p>
                  </div>
                  <span className="shrink-0 text-sm tabular-nums text-neutral-700 dark:text-neutral-300">
                    {usdCents.format(s.amount)}
                    <span className="text-neutral-400 dark:text-neutral-500">/{CYCLE_SHORT[s.billing_cycle] ?? "mo"}</span>
                  </span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
        <button
          type="button"
          onClick={() => setEditing({ mode: "add", accountId: account.id })}
          className="chip mt-3 flex h-11 w-full cursor-pointer items-center justify-center gap-1.5 rounded-full text-sm text-neutral-700 transition-transform active:scale-[0.98] dark:text-neutral-300"
        >
          <Plus className="size-4" />
          Add subscription
        </button>
      </div>
      {hiddenList}
    </Panel>
  )
}

/**
 * A bank-card-shaped face: institution and type up top, name and last four
 * below. With a picture, the name and last four go under it instead.
 */
function CardFace({ account, face, art, onDark }: { account: Account; face: string[]; art: string | null; onDark?: boolean }) {
  if (art) {
    return (
      <div>
        <div className="relative aspect-[1.586] w-full overflow-hidden rounded-2xl shadow-[0_8px_20px_-8px_rgba(0,0,0,0.45)]">
          <Image src={artSrc(art)} alt="" fill unoptimized draggable={false} className="object-cover" />
        </div>
        <div
          className={cn(
            "flex items-baseline justify-between gap-2 px-1 pt-5",
            onDark ? "text-white" : "text-neutral-900 dark:text-neutral-100"
          )}
        >
          <p className="min-w-0 truncate text-[15px] font-medium">{account.name}</p>
          {account.last_four && <p className="shrink-0 font-mono text-sm tracking-widest opacity-70">•••• {account.last_four}</p>}
        </div>
      </div>
    )
  }
  const tappable = account.account_type === "credit_card" || account.account_type === "debit"
  return (
    <div
      className="relative aspect-[1.586] w-full overflow-hidden rounded-2xl text-white shadow-[0_8px_20px_-8px_rgba(0,0,0,0.45)]"
      style={{ background: `linear-gradient(135deg, ${face[0]} 0%, ${face[1]} 100%)` }}
    >
      {/* Two soft diagonal bands for a bit of sheen. */}
      <span aria-hidden className="pointer-events-none absolute -right-10 -top-16 h-56 w-28 rotate-[30deg] bg-white/[0.07]" />
      <span aria-hidden className="pointer-events-none absolute right-12 -top-16 h-56 w-12 rotate-[30deg] bg-white/[0.05]" />

      {/* Pinned to the edges instead of h-full: iPhone Safari ignores the
          card's padding there and cuts off the bottom row. */}
      <div className="flex flex-col justify-between" style={{ position: "absolute", inset: 16 }}>
        <div className="flex items-start justify-between gap-2">
          <p className="truncate text-sm font-medium text-white/80">{account.institution || TYPE_LABEL[account.account_type] || "Account"}</p>
          <p className="shrink-0 text-xs font-semibold tracking-wider text-white/70 uppercase">{TYPE_LABEL[account.account_type] ?? ""}</p>
        </div>
        {tappable && <Nfc aria-hidden className="size-5 text-white/60" strokeWidth={1.75} />}
        <div className="flex items-end justify-between gap-2">
          <p className="min-w-0 truncate text-lg leading-tight font-semibold">{account.name}</p>
          {account.last_four && (
            <p className="shrink-0 font-mono text-sm tracking-widest text-white/85">•••• {account.last_four}</p>
          )}
        </div>
      </div>
    </div>
  )
}

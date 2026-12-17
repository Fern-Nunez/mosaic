"use client"

import * as React from "react"
import { Dialog } from "@base-ui/react/dialog"
import { X } from "lucide-react"

import { Medal } from "@/components/app/medal"
import { MedalMoment } from "@/components/app/medal-moment"
import { MosaicPicture } from "@/components/app/mosaic-picture"
import { usePrefs } from "@/components/app/prefs-context"
import { CATEGORY_META } from "@/components/app/trends/meta"
import { useHabits } from "@/components/dashboard/habits-context"
import { useWorkspace } from "@/components/dashboard/workspace-context"
import { shiftKey } from "@/lib/app/dates"
import {
  FIRST_MOSAIC_MONTH,
  MOSAIC_SECTIONS,
  monthName,
  monthOf,
  readMedals,
  readMosaic,
  type MosaicArt,
  type MosaicLogs,
  type SectionMedal,
  type SectionProgress,
} from "@/lib/app/mosaic"
import { isSectionOn } from "@/lib/app/prefs"

export type MosaicData = {
  /** This month's picture, by month. Two around the 1st, when the phone may be a day off from the server. */
  art: Record<string, MosaicArt>
  /** This month's, and far enough back for the medals. */
  logs: MosaicLogs
  /** Whose logs these are. Right after switching dashboards they're still the old one's. */
  workspace: string
}

type Finished = { month: string; art: MosaicArt; on: boolean[]; percent: number; sections: SectionProgress[] }

/** This month's picture. Tap it for the big one, how each section is doing, and past months. */
export function MosaicCard({ data, today }: { data: MosaicData; today: string }) {
  const { prefs, userId } = usePrefs()
  const { active } = useWorkspace()
  const { habits, completions, loaded } = useHabits()
  const [open, setOpen] = React.useState(false)

  const month = monthOf(today)
  const art = data.art[month]
  const now = React.useMemo(
    () => (art && loaded ? readMosaic(art, month, { logs: data.logs, habits, completions, prefs, today }) : null),
    [art, loaded, month, data.logs, habits, completions, prefs, today]
  )
  const current = loaded && data.workspace === active.id
  const medals = React.useMemo(
    () => (current ? readMedals({ logs: data.logs, habits, completions, prefs, today }) : null),
    [current, data.logs, habits, completions, prefs, today]
  )
  if (!art || !MOSAIC_SECTIONS.some((id) => isSectionOn(prefs, id))) return null

  const name = monthName(month)
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={!now}
        aria-label={`${name} picture${now ? `, ${now.percent}% uncovered` : ""}. Open it`}
        className="glass flex w-full cursor-pointer flex-col gap-3 rounded-2xl p-4 text-left transition-transform active:scale-[0.985]"
      >
        <span className="text-[15px] text-neutral-900 dark:text-neutral-100">Monthly Mosaic</span>
        <MosaicPicture
          art={art}
          on={now?.on ?? null}
          seenKey={`mosaic-seen:${userId}:${active.id}:${month}`}
          label={`${name} so far`}
        />
        <span className="flex items-baseline justify-between gap-4">
          <span className="text-[15px] text-neutral-900 dark:text-neutral-100">{name}</span>
          <span className="text-2xl font-medium tracking-tight tabular-nums text-neutral-900 dark:text-neutral-100">
            {now ? `${now.percent}%` : "\u00a0"}
          </span>
        </span>
      </button>
      {now && (
        <MosaicDialog open={open} onClose={() => setOpen(false)} month={month} current={{ month, art, ...now }} medals={medals ?? []} today={today} />
      )}
      <MedalMoment key={active.id} medals={medals} today={today} storageKey={`mosaic-medals:${userId}:${active.id}`} />
    </>
  )
}

function MosaicDialog({
  open,
  onClose,
  month,
  current,
  medals,
  today,
}: {
  open: boolean
  onClose: () => void
  month: string
  current: Finished
  medals: SectionMedal[]
  today: string
}) {
  const popup = React.useRef<HTMLDivElement>(null)
  const { prefs } = usePrefs()
  const { habits, completions } = useHabits()
  const [picked, setPicked] = React.useState<string | null>(null)
  const [past, setPast] = React.useState<{ last: string; data: { art: Record<string, MosaicArt>; logs: MosaicLogs | null } } | null>(null)
  const [failed, setFailed] = React.useState(false)

  // The shelf loads the first time this opens, once there's a month to show.
  const last = monthOf(shiftKey(`${month}-01`, -1))
  const wants = open && last >= FIRST_MOSAIC_MONTH && past?.last !== last
  React.useEffect(() => {
    if (!wants) return
    let cancelled = false
    fetch(`/api/mosaic?last=${last}`)
      .then((res) => (res.ok ? res.json() : Promise.reject()))
      .then(
        (data) => {
          if (cancelled) return
          setPast({ last, data })
          setFailed(false)
        },
        () => !cancelled && setFailed(true)
      )
    return () => {
      cancelled = true
    }
  }, [wants, last])

  const shelf = React.useMemo<Finished[]>(() => {
    const logs = past?.data.logs
    if (!logs) return []
    return Object.entries(past.data.art)
      .map(([m, art]) => ({ month: m, art, ...readMosaic(art, m, { logs, habits, completions, prefs, today }) }))
      .filter((f) => f.on.some(Boolean))
      .reverse()
  }, [past, habits, completions, prefs, today])

  const big = shelf.find((f) => f.month === picked) ?? current
  const finished = big.month !== month
  const title = (m: string) => (m.slice(0, 4) === month.slice(0, 4) ? monthName(m) : `${monthName(m)} ${m.slice(0, 4)}`)

  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()} onOpenChangeComplete={(next) => !next && setPicked(null)}>
      <Dialog.Portal>
        {/* Same dim and blur as the + menu. */}
        <Dialog.Backdrop
          className="fixed inset-0 z-50 bg-black/60 transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0"
          style={{ backdropFilter: "blur(14px)", WebkitBackdropFilter: "blur(14px)" }}
        />
        <Dialog.Popup
          ref={popup}
          initialFocus={popup}
          className="fixed inset-0 z-50 mx-auto flex w-full max-w-[440px] flex-col gap-5 overflow-y-auto overscroll-contain px-6 text-white outline-none transition-all duration-200 ease-out [scrollbar-width:none] data-ending-style:-translate-y-3 data-ending-style:opacity-0 data-starting-style:-translate-y-3 data-starting-style:opacity-0 [&::-webkit-scrollbar]:hidden"
          style={{
            paddingTop: "max(24px, calc(env(safe-area-inset-top) + 12px))",
            paddingBottom: "calc(env(safe-area-inset-bottom) + 40px)",
          }}
        >
          <div className="flex shrink-0 items-center justify-between gap-4">
            <div className="min-w-0">
              <Dialog.Title className="text-2xl font-medium tracking-tight">{title(big.month)}</Dialog.Title>
              {/* What it's a picture of stays a secret until the month is over. */}
              <p className="text-sm text-white/65 tabular-nums">
                {finished ? `${big.art.name} · ${big.percent}%` : `${big.percent}% uncovered`}
              </p>
            </div>
            <Dialog.Close
              aria-label="Close"
              className="-mr-2 flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full outline-none active:bg-white/15 focus-visible:bg-white/15"
            >
              <X className="size-5" strokeWidth={1.75} />
            </Dialog.Close>
          </div>

          <MosaicPicture key={big.month} art={big.art} on={big.on} label={finished ? big.art.name : `${monthName(big.month)} so far`} className="shrink-0" />

          <ul className="flex shrink-0 flex-col">
            {big.sections.map((s) => (
              <li key={s.id} className="flex min-h-10 items-center gap-3 border-t border-white/10 text-[15px] first:border-t-0">
                <span className="size-2.5 shrink-0 rounded-[3px]" style={{ backgroundColor: CATEGORY_META[s.id].color }} />
                <span className="flex-1">{CATEGORY_META[s.id].label}</span>
                <span className="text-sm text-white/65 tabular-nums">
                  {s.done} of {s.total} {s.unit}
                  {s.total === 1 ? "" : "s"}
                </span>
                {/* Medals are about the last 30 days, so past months don't have them. */}
                {!finished && <Medal tier={medals.find((m) => m.id === s.id)?.tier ?? 0} section={s.id} size={22} className="shrink-0" />}
              </li>
            ))}
          </ul>

          {failed && !past && <p className="text-sm text-white/65">Couldn&apos;t load past months. Close this and try again.</p>}
          {shelf.length > 0 && (
            <div className="flex shrink-0 flex-col gap-3 pt-2">
              <h3 className="text-[15px]">Past months</h3>
              <div className="grid grid-cols-3 gap-3">
                {[...(finished ? [current] : []), ...shelf].map((f) => (
                  <button
                    key={f.month}
                    type="button"
                    aria-pressed={f.month === big.month}
                    onClick={() => {
                      setPicked(f.month)
                      popup.current?.scrollTo({ top: 0, behavior: "smooth" })
                    }}
                    className="cursor-pointer text-left outline-none transition-transform active:scale-[0.97] focus-visible:opacity-80"
                  >
                    <MosaicPicture art={f.art} on={f.on} label="" />
                    <span className="mt-1.5 block truncate text-[13px] text-white/85">{f.month === month ? "This month" : title(f.month)}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

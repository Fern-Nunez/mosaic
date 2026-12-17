"use client"

import * as React from "react"
import { Dialog } from "@base-ui/react/dialog"

import { Medal } from "@/components/app/medal"
import { CATEGORY_META } from "@/components/app/trends/meta"
import { shiftKey } from "@/lib/app/dates"
import { MEDALS, type SectionMedal } from "@/lib/app/mosaic"

/** Lets the sheet close and the habits confetti have its turn first. */
const WAIT_MS = 1200

/** Per section: the medal last seen, and the day each one was last celebrated. */
type Seen = Partial<Record<string, { tier: number; days: Record<number, string> }>>

const read = (key: string): Seen | null => {
  try {
    return JSON.parse(window.localStorage.getItem(key) ?? "null")
  } catch {
    return null
  }
}

/** "23 of the last 30 days" */
function detail({ done, total, unit }: SectionMedal) {
  if (unit === "workout") return `${done} of ${total} in the last 4 weeks`
  if (unit === "week") return `${done} of the last ${total} weeks`
  return total === 30 ? `${done} of the last 30 days` : `${done} of ${total} days`
}

/** Fills the screen when a section reaches a new medal. Tap anywhere to close. */
export function MedalMoment({ medals, today, storageKey }: { medals: SectionMedal[] | null; today: string; storageKey: string }) {
  const [queue, setQueue] = React.useState<SectionMedal[]>([])
  const [open, setOpen] = React.useState(false)

  React.useEffect(() => {
    if (!medals) return
    const check = () => {
      // Something else is open: wait for it to close.
      if (document.querySelector("[role=dialog]")) {
        timer = window.setTimeout(check, WAIT_MS)
        return
      }
      const before = read(storageKey)
      const seen: Seen = { ...before }
      const won: SectionMedal[] = []
      for (const m of medals) {
        const last = before?.[m.id]
        const days = { ...last?.days }
        if (m.tier > (last?.tier ?? 0)) {
          // Medals you already had when this started count quietly, and going
          // back and forth over the line doesn't celebrate every time.
          if (last && !(days[m.tier] > shiftKey(today, -30))) won.push(m)
          for (let t = last?.tier ? last.tier + 1 : 1; t <= m.tier; t++) days[t] = today
        }
        seen[m.id] = { tier: m.tier, days }
      }
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(seen))
      } catch {
        // It can't be remembered (private mode), so it would show every time.
        return
      }
      if (won.length) {
        setQueue(won)
        setOpen(true)
      }
    }
    let timer = window.setTimeout(check, WAIT_MS)
    return () => window.clearTimeout(timer)
  }, [medals, today, storageKey])

  const medal = queue[0]
  const next = () => (queue.length > 1 ? setQueue(queue.slice(1)) : setOpen(false))

  return (
    <Dialog.Root open={open} onOpenChange={(isOpen) => !isOpen && next()}>
      <Dialog.Portal>
        {/* Same dim and blur as the + menu. */}
        <Dialog.Backdrop
          className="fixed inset-0 z-50 bg-black/60 transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0"
          style={{ backdropFilter: "blur(14px)", WebkitBackdropFilter: "blur(14px)" }}
        />
        <Dialog.Popup
          onClick={next}
          className="fixed inset-0 z-50 flex cursor-pointer flex-col items-center justify-center text-white outline-none transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0"
        >
          {medal && (
            // A new key starts the tiles over for the next one.
            <React.Fragment key={medal.id}>
              <Medal tier={medal.tier} section={medal.id} size={176} popIn />
              <div className="flex flex-col items-center gap-1 pt-7 animate-in fade-in-0 fill-mode-both delay-700 duration-500">
                <Dialog.Title className="text-2xl font-medium tracking-tight">{medal.tier ? MEDALS[medal.tier - 1].name : ""}</Dialog.Title>
                <Dialog.Description className="text-sm text-white/65 tabular-nums">
                  {CATEGORY_META[medal.id].title} · {detail(medal)}
                </Dialog.Description>
              </div>
            </React.Fragment>
          )}
          <button type="button" className="sr-only">
            Close
          </button>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

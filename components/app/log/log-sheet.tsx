"use client"

import * as React from "react"
import { useRouter } from "next/navigation"

import {
  JournalForm,
  MoneyForm,
  NotesForm,
  NutritionForm,
  SleepForm,
  SupplementForm,
  TaskForm,
  WeightForm,
  WorkoutForm,
  type LogContext,
} from "@/components/app/log/forms"
import { QUICK_ACTIONS, type LoggerId } from "@/components/app/quick-actions"
import { CATEGORY_META } from "@/components/app/trends/meta"
import { useToday } from "@/components/app/use-today"
import { useWorkspace } from "@/components/dashboard/workspace-context"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import { createClient } from "@/lib/supabase/client"

const FORMS: Record<LoggerId, React.ComponentType<{ ctx: LogContext }>> = {
  money: MoneyForm,
  workout: WorkoutForm,
  journal: JournalForm,
  sleep: SleepForm,
  weight: WeightForm,
  notes: NotesForm,
  nutrition: NutritionForm,
  supplement: SupplementForm,
  task: TaskForm,
}

/**
 * Each logger's title icon in its category color, the same ones the
 * Trends tab uses. Tasks turn into habits, so they share its green.
 * Notes has no Trends category and stays white.
 */
const ICON_COLOR: Partial<Record<LoggerId, string>> = {
  money: CATEGORY_META.money.color,
  workout: CATEGORY_META.workout.color,
  journal: CATEGORY_META.journal.color,
  sleep: CATEGORY_META.sleep.color,
  weight: CATEGORY_META.weight.color,
  nutrition: CATEGORY_META.nutrition.color,
  supplement: CATEGORY_META.supplements.color,
  task: CATEGORY_META.habits.color,
}

/** Past this far down (px), letting go closes the sheet. */
const CLOSE_DISTANCE = 110
/** Or a quick flick: faster than this (px per ms) closes it too. */
const CLOSE_SPEED = 0.6

/**
 * Drag the sheet down by its top to put it away. The sheet follows your
 * finger (moved directly, not through React state, so it stays smooth);
 * let go far enough or fast enough and it slides off and closes,
 * otherwise it springs back up.
 */
function useDragToClose(sheetRef: React.RefObject<HTMLDivElement | null>, onClose: () => void) {
  const start = React.useRef<{ y: number; t: number; id: number } | null>(null)
  const last = React.useRef({ y: 0, t: 0, dy: 0 })

  const move = (dy: number, animate: boolean) => {
    const el = sheetRef.current
    if (!el) return
    // Opacity listed too, so the sheet's own fade on close still runs.
    const ease = "220ms cubic-bezier(0.32, 0.72, 0, 1)"
    el.style.transition = animate ? `transform ${ease}, opacity ${ease}` : "none"
    el.style.transform = dy ? `translateY(${dy}px)` : ""
  }

  return {
    onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
      // Not when the press starts on a button in the row.
      if ((e.target as HTMLElement).closest("button")) return
      start.current = { y: e.clientY, t: e.timeStamp, id: e.pointerId }
      last.current = { y: e.clientY, t: e.timeStamp, dy: 0 }
      e.currentTarget.setPointerCapture(e.pointerId)
    },
    onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
      const s = start.current
      if (!s || e.pointerId !== s.id) return
      // Only downward; a little resistance if pulled up.
      const raw = e.clientY - s.y
      const dy = raw > 0 ? raw : raw / 6
      last.current = { y: e.clientY, t: e.timeStamp, dy }
      move(dy, false)
    },
    onPointerUp(e: React.PointerEvent<HTMLDivElement>) {
      const s = start.current
      if (!s || e.pointerId !== s.id) return
      start.current = null
      const { dy } = last.current
      const speed = dy / Math.max(1, e.timeStamp - s.t)
      if (dy > CLOSE_DISTANCE || (dy > 20 && speed > CLOSE_SPEED)) {
        // Slide the rest of the way off, then close.
        const el = sheetRef.current
        move(el ? el.offsetHeight : 600, true)
        onClose()
      } else {
        move(0, true)
      }
    },
    onPointerCancel() {
      start.current = null
      move(0, true)
    },
  }
}

/** Bottom sheet holding whichever logger was picked from the + menu. */
export function LogSheet({
  logger,
  userId,
  mealPhoto,
  onClose,
}: {
  logger: LoggerId | null
  userId: string
  mealPhoto: File | null
  onClose: () => void
}) {
  const router = useRouter()
  const supabase = React.useMemo(() => createClient(), [])
  const { active } = useWorkspace()
  const today = useToday()
  const sheetRef = React.useRef<HTMLDivElement>(null)
  // Keep showing the last form while the sheet animates closed.
  const [shown, setShown] = React.useState<LoggerId | null>(logger)
  if (logger && logger !== shown) setShown(logger)

  const drag = useDragToClose(sheetRef, onClose)
  // Each open starts in place, even if the last one was dragged away.
  const isOpen = logger !== null
  React.useEffect(() => {
    if (!isOpen || !sheetRef.current) return
    sheetRef.current.style.transform = ""
    sheetRef.current.style.transition = ""
  }, [isOpen])

  const action = QUICK_ACTIONS.find((a) => a.id === shown)
  const Form = shown ? FORMS[shown] : null

  const ctx: LogContext | null = today
    ? {
        supabase,
        userId,
        workspace: active.id,
        today,
        mealPhoto,
        done: () => {
          onClose()
          // Re-run the server components so Today and Trends show the new entry.
          router.refresh()
        },
      }
    : null

  return (
    <Sheet open={logger !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        side="bottom"
        // Focus the sheet itself, not the first field, so the keyboard
        // doesn't jump up before you've decided what to tap.
        initialFocus={sheetRef}
        ref={sheetRef}
        tabIndex={-1}
        // Near-black like the app, with a soft light rim along the top edge.
        className="mx-auto max-h-[92svh] max-w-[440px] gap-0 overflow-x-hidden overflow-y-auto overscroll-contain rounded-t-[32px] border-0 bg-white px-5 pt-3 text-neutral-900 shadow-[inset_0_1px_0_rgb(255_255_255/0.12),0_-20px_60px_rgb(0_0_0/0.6)] dark:bg-[#0a0a0b] dark:text-neutral-100"
        style={{ paddingBottom: "max(20px, env(safe-area-inset-bottom))" }}
      >
        {/* Grab area: the handle and the title row. Drag down to put the
            sheet away. touch-none so the drag doesn't scroll the page. */}
        <div {...drag} className="-mx-5 -mt-3 cursor-grab touch-none px-5 pt-3 active:cursor-grabbing">
        <div aria-hidden className="mx-auto mb-4 h-1 w-9 rounded-full bg-neutral-300 dark:bg-white/15" />
        {action && (
          <div className="mb-5 flex items-center gap-2.5 pr-10">
            <action.icon
              className="size-4 text-neutral-900 dark:text-white"
              style={{ color: ICON_COLOR[action.id] }}
            />
            {/* The serif from "Good Evening" on Today. Named directly: the sheet
                renders outside the /app wrapper that sets font-serif. */}
            <SheetTitle className="[font-family:var(--font-caladea),Georgia,serif] text-[15px] leading-none font-normal tracking-tight text-neutral-900 dark:text-white">{action.title}</SheetTitle>
            <SheetDescription className="sr-only">Fill in the details and save.</SheetDescription>
          </div>
        )}
        </div>
        {/* Keyed so each open starts with a fresh, empty form. */}
        {Form && ctx && <Form key={`${shown}-${logger === null ? "closed" : "open"}`} ctx={ctx} />}
      </SheetContent>
    </Sheet>
  )
}

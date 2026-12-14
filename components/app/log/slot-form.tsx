"use client"

import * as React from "react"
import { Check } from "lucide-react"

import { ErrorText, SaveButton, UnitInput, toNumber } from "@/components/app/log/fields"
import type { LogContext } from "@/components/app/log/forms"
import { slotLabel, type Program, type Slot, type SlotExercise } from "@/lib/app/program"
import { doneToday, isDeload, nextSlot, type SlotLog } from "@/lib/app/slots"
import { cn } from "@/lib/utils"

const missingTable = (message: string) => /relation|schema cache|does not exist/i.test(message)
const NEED_SQL = "Run the workout slots SQL (20261213_workout_slots.sql) in Supabase first."

type Last = { sets: number | null; reps: number | null; weight: number | null; unit: string | null }
type Row = { done: boolean; sets: string; reps: string; weight: string }

/** The top of a "6-12" range, or the number itself. Null for "max". */
function topOf(target: string) {
  const n = Number(target.split("-").pop())
  return Number.isFinite(n) ? n : null
}

function Tick({ on }: { on: boolean }) {
  return (
    <span
      className={cn(
        "flex size-6 shrink-0 items-center justify-center rounded-full border-[1.5px] transition-colors",
        on ? "border-[#2FA36B] bg-[#2FA36B] text-white" : "border-neutral-400 dark:border-neutral-600"
      )}
    >
      {on && <Check className="size-3.5" strokeWidth={3} />}
    </span>
  )
}

/**
 * The workout logger when a slot program is on. Opens on the next slot in
 * the rotation with every exercise laid out, prefilled with the program's
 * sets and the last weight you used. One save logs it all.
 */
export function SlotForm({ ctx, program, onOther }: { ctx: LogContext; program: Program; onOther: () => void }) {
  const [logs, setLogs] = React.useState<SlotLog[] | null>(null)
  const [last, setLast] = React.useState<Map<string, Last>>(new Map())
  const [pick, setPick] = React.useState<number | null>(null)
  const [loadError, setLoadError] = React.useState<string | null>(null)

  React.useEffect(() => {
    let cancelled = false
    const names = program.slots.flatMap((s) => s.exercises.map((e) => e.name))
    Promise.all([
      ctx.supabase
        .from("workout_slot_logs")
        .select("date, slot, status, created_at")
        .eq("workspace", ctx.workspace)
        .eq("program", program.id),
      ctx.supabase
        .from("gym_weight")
        .select("exercise, sets, reps, weight, unit")
        .eq("workspace", ctx.workspace)
        .in("exercise", names)
        .order("date", { ascending: false })
        .limit(300),
    ]).then(([logRes, liftRes]) => {
      if (cancelled) return
      if (logRes.error) {
        setLoadError(missingTable(logRes.error.message) ? NEED_SQL : logRes.error.message)
        setLogs([])
      } else setLogs((logRes.data ?? []) as SlotLog[])
      const seen = new Map<string, Last>()
      for (const row of (liftRes.data ?? []) as (Last & { exercise: string })[]) {
        if (!seen.has(row.exercise)) seen.set(row.exercise, row)
      }
      setLast(seen)
    })
    return () => {
      cancelled = true
    }
  }, [ctx.supabase, ctx.workspace, program])

  if (logs === null) {
    return <div className="min-h-64" aria-busy="true" />
  }

  const next = nextSlot(program, logs)
  const slot = program.slots.find((s) => s.n === pick) ?? next
  const deload = isDeload(program, logs)
  const finished = doneToday(program, logs, ctx.today)

  return (
    <div className="flex flex-col gap-4">
      {loadError && <ErrorText>{loadError}</ErrorText>}
      {finished && (
        <p className="rounded-2xl bg-[#2FA36B]/10 px-4 py-2.5 text-sm text-[#1F8A57] dark:text-[#5FD39A]">
          {slotLabel(finished)} is done for today. Nice.
        </p>
      )}

      <div className="flex flex-col gap-1.5">
        {/* Only shown on a deload rotation, since it changes the sets. */}
        {deload && (
          <span className="px-1 text-[13px] text-neutral-500 dark:text-neutral-400">
            Deload: half the sets, same weights
          </span>
        )}
        {/* The buttons stretch to fill the row edge to edge; a long program
            still scrolls instead of squeezing them. */}
        <div className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
          {program.slots.map((s) => (
            <button
              key={s.n}
              type="button"
              onClick={() => setPick(s.n)}
              aria-pressed={s.n === slot.n}
              aria-label={`Slot ${s.n}`}
              className={cn(
                "h-10 min-w-10 flex-1 shrink-0 cursor-pointer rounded-full border text-sm tabular-nums whitespace-nowrap transition-colors",
                s.n === slot.n ? "gloss" : "chip text-neutral-700 dark:text-neutral-300"
              )}
            >
              {s.n}
            </button>
          ))}
        </div>
      </div>

      {/* Keyed so switching slots starts that slot's rows fresh. */}
      <SlotSession key={slot.n} ctx={ctx} program={program} slot={slot} deload={deload} last={last} />

      <button
        type="button"
        onClick={onOther}
        className="cursor-pointer self-center py-1 text-sm text-neutral-500 underline-offset-4 hover:underline dark:text-neutral-400"
      >
        Log something outside the program
      </button>
    </div>
  )
}

function SlotSession({
  ctx,
  program,
  slot,
  deload,
  last,
}: {
  ctx: LogContext
  program: Program
  slot: Slot
  deload: boolean
  last: Map<string, Last>
}) {
  const [rows, setRows] = React.useState<Row[]>(() =>
    slot.exercises.map((e) => {
      const prev = last.get(e.name)
      const sets = deload ? Math.ceil(e.sets / 2) : e.sets
      return {
        done: false,
        sets: String(sets),
        reps: prev?.reps != null ? String(prev.reps) : "",
        weight: prev?.weight != null ? String(prev.weight) : "",
      }
    })
  )
  const [miles, setMiles] = React.useState("")
  const [minutes, setMinutes] = React.useState("")
  const [checks, setChecks] = React.useState<boolean[]>(() => (slot.checklist ?? []).map(() => false))
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  const update = (i: number, patch: Partial<Row>) =>
    setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)))

  async function save(status: "done" | "skipped") {
    setError(null)
    const picked = rows.map((r, i) => ({ r, e: slot.exercises[i] })).filter(({ r }) => r.done)
    const distance = toNumber(miles)
    const mins = toNumber(minutes)
    const hasCardio = (distance ?? 0) > 0 || (mins ?? 0) > 0

    if (status === "done" && slot.kind !== "rest" && !picked.length && !hasCardio) {
      return setError(slot.kind === "cardio" ? "Enter the ride/run or check off an exercise." : "Check off at least one exercise.")
    }
    if (status === "done" && slot.cardio?.activity === "run" && hasCardio && (!distance || !mins)) {
      return setError("For the run, enter both miles and minutes.")
    }

    setBusy(true)
    // The slot log goes first, so a missing table stops before anything else saves.
    const logRes = await ctx.supabase
      .from("workout_slot_logs")
      .insert({ user_id: ctx.userId, workspace: ctx.workspace, date: ctx.today, program: program.id, slot: slot.n, status })
      .select("id")
      .single()
    if (logRes.error) {
      setBusy(false)
      return setError(missingTable(logRes.error.message) ? NEED_SQL : logRes.error.message)
    }

    const saves: PromiseLike<{ error: { message: string } | null }>[] = []
    if (status === "done" && picked.length) {
      saves.push(
        ctx.supabase.from("gym_weight").insert(
          picked.map(({ r, e }) => {
            const weight = toNumber(r.weight)
            const prevUnit = last.get(e.name)?.unit
            return {
              user_id: ctx.userId,
              workspace: ctx.workspace,
              date: ctx.today,
              workout_class: slotLabel(slot),
              exercise: e.name,
              sets: toNumber(r.sets),
              reps: toNumber(r.reps),
              weight: weight && weight > 0 ? weight : null,
              unit: weight && weight > 0 ? (prevUnit === "kg" ? "kg" : "lbs") : "bodyweight",
              personal_record: false,
              notes: e.hold ? "seconds" : null,
            }
          })
        )
      )
    }
    if (status === "done" && slot.cardio && hasCardio) {
      saves.push(
        slot.cardio.activity === "run"
          ? ctx.supabase.from("runs").insert({
              user_id: ctx.userId,
              workspace: ctx.workspace,
              date: ctx.today,
              distance_miles: distance,
              duration_seconds: Math.round(mins! * 60),
            })
          : ctx.supabase.from("cardio").insert({
              user_id: ctx.userId,
              workspace: ctx.workspace,
              date: ctx.today,
              activity: "bike",
              distance: distance && distance > 0 ? distance : null,
              distance_unit: "mi",
              duration_seconds: mins && mins > 0 ? Math.round(mins * 60) : null,
            })
      )
    }
    const results = await Promise.all(saves)
    const failed = results.find((r) => r.error)
    if (failed?.error) {
      // Undo the slot log so trying again doesn't move the rotation twice.
      await ctx.supabase.from("workout_slot_logs").delete().eq("id", logRes.data.id)
      setBusy(false)
      return setError(failed.error.message)
    }
    setBusy(false)
    ctx.done()
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        save("done")
      }}
      className="flex flex-col gap-4"
    >
      {/* Serif like the page titles. */}
      <h3 className="px-1 [font-family:var(--font-caladea),Georgia,serif] text-[32px] leading-none tracking-tight">{slot.name}</h3>

      {slot.kind === "rest" && (
        <p className="text-[15px] text-neutral-600 dark:text-neutral-300">
          Take it whenever you need it. No more than 3 lifting slots in a row without one.
        </p>
      )}

      {slot.cardio && (
        <div className="flex gap-2">
          <UnitInput unit="mi" value={miles} onChange={(e) => setMiles(e.target.value)} aria-label={`${slot.cardio.activity === "run" ? "Run" : "Ride"} miles`} />
          <UnitInput unit="min" value={minutes} onChange={(e) => setMinutes(e.target.value)} aria-label={`${slot.cardio.activity === "run" ? "Run" : "Ride"} minutes`} />
        </div>
      )}

      {slot.exercises.length > 0 && (
        <ul className="overflow-hidden rounded-3xl bg-neutral-100 dark:bg-white/[0.04] dark:shadow-[inset_0_0_0_1px_rgb(255_255_255/0.05)]">
          {slot.exercises.map((e, i) => (
            <ExerciseRow
              key={e.name}
              exercise={e}
              row={rows[i]}
              deload={deload}
              last={last.get(e.name)}
              onChange={(patch) => update(i, patch)}
            />
          ))}
        </ul>
      )}

      {slot.checklist && (
        <ul className="flex flex-col">
          {slot.checklist.map((item, i) => (
            <li key={item}>
              <button
                type="button"
                onClick={() => setChecks((cs) => cs.map((c, j) => (j === i ? !c : c)))}
                aria-pressed={checks[i]}
                className="flex min-h-11 w-full cursor-pointer items-center gap-3 text-left text-[15px]"
              >
                <Tick on={checks[i]} />
                {item}
              </button>
            </li>
          ))}
        </ul>
      )}

      <ErrorText>{error}</ErrorText>
      <SaveButton busy={busy}>{slot.kind === "rest" ? "Take the rest day" : `Finish slot ${slot.n}`}</SaveButton>
      {slot.kind !== "rest" && (
        <button
          type="button"
          disabled={busy}
          onClick={() => save("skipped")}
          className="-mt-2 h-10 cursor-pointer text-sm text-neutral-500 disabled:opacity-40 dark:text-neutral-400"
        >
          Skip slot {slot.n} and move on
        </button>
      )}
    </form>
  )
}

/**
 * One line per exercise: name and target. Tapping it ticks it and opens
 * the sets / reps / weight boxes, already filled from the program and
 * last time, so a normal session is just a tap per exercise.
 */
function ExerciseRow({
  exercise: e,
  row,
  deload,
  last,
  onChange,
}: {
  exercise: SlotExercise
  row: Row
  deload: boolean
  last: Last | undefined
  onChange: (patch: Partial<Row>) => void
}) {
  const sets = deload ? Math.ceil(e.sets / 2) : e.sets
  const top = topOf(e.target)
  const edit = (patch: Partial<Row>) => onChange({ ...patch, done: true })
  const lastWeight = last?.weight != null ? `${last.weight} ${last.unit === "kg" ? "kg" : "lb"}` : null

  return (
    <li className="border-t border-white first:border-t-0 dark:border-white/[0.05]">
      <button
        type="button"
        onClick={() => onChange({ done: !row.done })}
        aria-pressed={row.done}
        aria-expanded={row.done}
        className="flex min-h-14 w-full cursor-pointer items-center gap-3 px-4 py-2.5 text-left"
      >
        <Tick on={row.done} />
        <span className="min-w-0 flex-1 text-[15px] font-medium">{e.name}</span>
        <span className="shrink-0 text-sm text-neutral-500 tabular-nums dark:text-neutral-400">
          {sets} × {e.target}
          {e.hold ? "s" : ""}
        </span>
      </button>
      {row.done && (
        <div className="flex flex-col gap-2 px-4 pb-3 pl-[52px]">
          {(e.note || e.per || lastWeight) && (
            <span className="text-xs text-neutral-500 dark:text-neutral-400">
              {[e.per, e.note, lastWeight && `last ${lastWeight}`].filter(Boolean).join(" · ")}
            </span>
          )}
          <div className="flex gap-2">
            <UnitInput unit="sets" value={row.sets} onChange={(ev) => edit({ sets: ev.target.value })} inputMode="numeric" aria-label="Sets" className="[&_input]:h-11" />
            <UnitInput
              unit={e.hold ? "sec" : "reps"}
              value={row.reps}
              onChange={(ev) => edit({ reps: ev.target.value })}
              inputMode="numeric"
              aria-label={e.hold ? "Seconds" : "Reps"}
              placeholder={top ? String(top) : undefined}
              className="[&_input]:h-11"
            />
            <UnitInput
              unit={last?.unit === "kg" ? "kg" : "lb"}
              value={row.weight}
              onChange={(ev) => edit({ weight: ev.target.value })}
              aria-label="Weight, empty for bodyweight"
              placeholder="BW"
              className="[&_input]:h-11"
            />
          </div>
        </div>
      )}
    </li>
  )
}

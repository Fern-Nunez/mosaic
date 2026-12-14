"use client"

import * as React from "react"
import type { SupabaseClient } from "@supabase/supabase-js"
import { Camera, Check, Loader2, MessageSquareText, Repeat2, X } from "lucide-react"

import {
  BigNumber,
  DatePill,
  ErrorText,
  More,
  NumberInput,
  Recents,
  SaveButton,
  Segmented,
  Stepper,
  TextArea,
  TextInput,
  UnitInput,
  UnitToggle,
  toNumber,
} from "@/components/app/log/fields"
import { SlotForm } from "@/components/app/log/slot-form"
import { useHabits } from "@/components/dashboard/habits-context"
import { usePrefs } from "@/components/app/prefs-context"
import type { TxType } from "@/lib/app/money"
import { supplementDue, supplementSchedule } from "@/lib/app/prefs"
import { getProgram } from "@/lib/app/program"
import { CARDIO, type CardioActivity } from "@/lib/app/workouts"
import { scheduleLabel, WEEKDAY_SHORT } from "@/lib/habits"
import { cn } from "@/lib/utils"

export type LogContext = {
  supabase: SupabaseClient
  userId: string
  workspace: string
  /** The phone's today, "YYYY-MM-DD". */
  today: string
  /** Close the sheet and refresh the page data. */
  done: () => void
  /** Photo taken right from the + menu, for the meal logger. */
  mealPhoto?: File | null
}

type FormProps = { ctx: LogContext }

const missingTable = (message: string) => /relation|schema cache|does not exist/i.test(message)

/** Submit wrapper: tracks busy + error so each form stays short. */
function useSave(ctx: LogContext) {
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  async function run(save: () => PromiseLike<{ error: { message: string } | null }>) {
    setBusy(true)
    setError(null)
    const { error: err } = await save()
    setBusy(false)
    if (err) {
      setError(err.message)
      return false
    }
    ctx.done()
    return true
  }
  return { busy, error, setError, run }
}

/** Bottom of every logger: the date as a small pill, then Save. */
function Finish({
  ctx,
  date,
  setDate,
  busy,
  disabled,
  children,
}: {
  ctx: LogContext
  date: string
  setDate: (v: string) => void
  busy: boolean
  disabled?: boolean
  children: React.ReactNode
}) {
  return (
    <div className="mt-2 flex items-center gap-2">
      <DatePill value={date} onChange={setDate} today={ctx.today} className="h-14 px-4" />
      <SaveButton busy={busy} disabled={disabled} className="mt-0 flex-1">
        {children}
      </SaveButton>
    </div>
  )
}

/* ----------------------------------------------------------------- Money */

const EXPENSE_CATEGORIES = [
  "Food", "Groceries", "Transportation", "Bills", "Utilities", "Housing", "Streaming",
  "Entertainment", "Shopping", "Medical", "Personal", "Business", "Gifts", "Travel", "Other",
] as const

/** A saved transaction, for editing. */
export type EditableTransaction = {
  id: string
  date: string
  amount: number
  transaction_type: TxType
  category: string | null
  description: string | null
  payment_method: string | null
}

const PAYBACK_METHODS = [
  { value: "zelle", label: "Zelle" },
  { value: "venmo", label: "Venmo" },
  { value: "cash_app", label: "Cash App" },
  { value: "cash", label: "Cash" },
] as const

/**
 * Log money, or (with `existing`) edit or delete a saved transaction.
 * "Paid back" is for someone sending you money for something you already
 * logged, like a friend Zelle-ing you for dinner you put on your card.
 */
export function MoneyForm({ ctx, existing }: FormProps & { existing?: EditableTransaction }) {
  const [type, setType] = React.useState<TxType>(existing?.transaction_type ?? "expense")
  const [amount, setAmount] = React.useState(existing ? Number(existing.amount).toFixed(2) : "")
  const [description, setDescription] = React.useState(existing?.description ?? "")
  const [category, setCategory] = React.useState<string | null>(
    existing && existing.transaction_type !== "income" ? existing.category : null
  )
  const [method, setMethod] = React.useState<string | null>(existing?.payment_method ?? (existing ? null : "zelle"))
  const [date, setDate] = React.useState(existing?.date ?? ctx.today)
  const [confirmDelete, setConfirmDelete] = React.useState(false)
  const { busy, error, setError, run } = useSave(ctx)

  function submit(e: React.FormEvent) {
    e.preventDefault()
    const value = toNumber(amount)
    if (!value || value <= 0) return setError("Enter an amount.")
    if (type === "reimbursement" && !category) return setError("Pick what it was for, so it comes off the right category.")
    const row = {
      date,
      amount: Math.round(value * 100) / 100,
      transaction_type: type,
      category: type === "income" ? "Income" : category,
      description: description.trim() || null,
      // Only paybacks ask how it came in; the others keep what they had.
      payment_method: type === "reimbursement" ? method : type === existing?.transaction_type ? (existing?.payment_method ?? null) : null,
    }
    run(() =>
      existing
        ? ctx.supabase.from("transactions").update(row).eq("id", existing.id)
        : ctx.supabase.from("transactions").insert({ ...row, workspace: ctx.workspace })
    )
  }

  function remove() {
    if (!existing) return
    if (!confirmDelete) return setConfirmDelete(true)
    run(() => ctx.supabase.from("transactions").delete().eq("id", existing.id))
  }

  const placeholder = { expense: "Chipotle", income: "Paycheck", reimbursement: "Alex for dinner" }[type]

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Segmented
        options={[
          { value: "expense", label: "Expense" },
          { value: "income", label: "Income" },
          { value: "reimbursement", label: "Paid back" },
        ] as const}
        value={type}
        onChange={(t) => {
          setType(t)
          setConfirmDelete(false)
        }}
      />
      <BigNumber label="Amount" value={amount} onChange={setAmount} placeholder="0.00" prefix="$" />
      <TextInput
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        placeholder={type === "reimbursement" ? `Who paid you back, e.g. ${placeholder}` : placeholder}
        aria-label={type === "reimbursement" ? "Who / what for" : "What for"}
      />
      {type === "reimbursement" && (
        <Segmented
          options={PAYBACK_METHODS as readonly { value: string; label: string }[]}
          value={method}
          onChange={(m) => setMethod(m === method ? null : m)}
        />
      )}
      {type !== "income" && (
        <div className="flex flex-col gap-1.5">
          <Stepper
            placeholder={type === "reimbursement" ? "It was for" : "Category"}
            options={EXPENSE_CATEGORIES.map((c) => ({ value: c, label: c }))}
            value={category}
            onChange={(c) => {
              setCategory(c)
              setError(null)
            }}
          />
        </div>
      )}
      <ErrorText>{error}</ErrorText>
      <Finish ctx={ctx} date={date} setDate={setDate} busy={busy}>
        {existing ? "Save changes" : "Save"}
      </Finish>
      {existing && (
        <button
          type="button"
          onClick={remove}
          disabled={busy}
          className={cn(
            "h-12 cursor-pointer rounded-full border text-base font-medium transition-colors disabled:opacity-50",
            confirmDelete
              ? "border-transparent bg-red-600 text-white active:bg-red-700"
              : "chip text-red-600 dark:text-red-400"
          )}
        >
          {confirmDelete ? "Tap again to delete" : "Delete transaction"}
        </button>
      )}
    </form>
  )
}

/* --------------------------------------------------------------- Workout */

type LiftRow = { exercise: string; sets: number | null; reps: number | null; weight: number | null; unit: string | null }

/** Opens on the next program slot when one is set in Extras; else the free logger. */
export function WorkoutForm({ ctx }: FormProps) {
  const { prefs } = usePrefs()
  const program = getProgram(prefs.trainingProgram)
  const [free, setFree] = React.useState(!program)
  if (program && !free) return <SlotForm ctx={ctx} program={program} onOther={() => setFree(true)} />
  return <FreeWorkoutForm ctx={ctx} onProgram={program ? () => setFree(false) : undefined} />
}

function FreeWorkoutForm({ ctx, onProgram }: FormProps & { onProgram?: () => void }) {
  const [mode, setMode] = React.useState<"lift" | "run" | CardioActivity>("lift")
  const [exercise, setExercise] = React.useState("")
  const [sets, setSets] = React.useState("3")
  const [reps, setReps] = React.useState("")
  const [weight, setWeight] = React.useState("")
  const [unit, setUnit] = React.useState<"lbs" | "kg" | "bodyweight">("lbs")
  const [miles, setMiles] = React.useState("")
  const [minutes, setMinutes] = React.useState("")
  const [swimUnit, setSwimUnit] = React.useState<"yd" | "m">("yd")
  const [date, setDate] = React.useState(ctx.today)
  const [recent, setRecent] = React.useState<LiftRow[]>([])
  const { busy, error, setError, run } = useSave(ctx)

  // Last time's numbers for each exercise, so repeating a lift is two taps.
  React.useEffect(() => {
    let cancelled = false
    ctx.supabase
      .from("gym_weight")
      .select("exercise, sets, reps, weight, unit")
      .eq("workspace", ctx.workspace)
      .order("date", { ascending: false })
      .limit(80)
      .then(({ data }) => {
        if (cancelled || !data) return
        const seen = new Map<string, LiftRow>()
        for (const row of data as LiftRow[]) if (!seen.has(row.exercise)) seen.set(row.exercise, row)
        setRecent([...seen.values()].slice(0, 12))
      })
    return () => {
      cancelled = true
    }
  }, [ctx.supabase, ctx.workspace])

  function pick(name: string) {
    const last = recent.find((r) => r.exercise === name)
    setExercise(name)
    if (!last) return
    if (last.sets) setSets(String(last.sets))
    if (last.reps) setReps(String(last.reps))
    if (last.weight != null) setWeight(String(last.weight))
    if (last.unit === "lbs" || last.unit === "kg" || last.unit === "bodyweight") setUnit(last.unit)
  }

  function submit(e: React.FormEvent) {
    e.preventDefault()
    if (mode !== "lift" && mode !== "run") {
      const distance = toNumber(miles)
      const mins = toNumber(minutes)
      if ((distance === null || distance <= 0) && (mins === null || mins <= 0)) {
        return setError("Enter a distance or how long it took.")
      }
      return run(async () => {
        const res = await ctx.supabase.from("cardio").insert({
          user_id: ctx.userId,
          workspace: ctx.workspace,
          date,
          activity: mode,
          distance: distance && distance > 0 ? distance : null,
          distance_unit: mode === "swim" ? swimUnit : "mi",
          duration_seconds: mins && mins > 0 ? Math.round(mins * 60) : null,
        })
        if (res.error && missingTable(res.error.message)) {
          return { error: { message: "Bike rides and swims need the cardio SQL run in Supabase first." } }
        }
        if (res.error && /check constraint|activity/i.test(res.error.message)) {
          return { error: { message: "Walks and hikes need the new SQL run in Supabase first (paid back + walk/hike)." } }
        }
        return res
      })
    }
    if (mode === "run") {
      const distance = toNumber(miles)
      const mins = toNumber(minutes)
      if (!distance || distance <= 0) return setError("Enter how far you ran.")
      if (!mins || mins <= 0) return setError("Enter how long it took.")
      return run(() =>
        ctx.supabase.from("runs").insert({
          user_id: ctx.userId,
          workspace: ctx.workspace,
          date,
          distance_miles: distance,
          duration_seconds: Math.round(mins * 60),
        })
      )
    }
    if (!exercise.trim()) return setError("Enter an exercise.")
    const w = unit === "bodyweight" ? null : toNumber(weight)
    run(() =>
      ctx.supabase.from("gym_weight").insert({
        user_id: ctx.userId,
        workspace: ctx.workspace,
        date,
        exercise: exercise.trim(),
        sets: toNumber(sets),
        reps: toNumber(reps),
        weight: w,
        unit,
        personal_record: false,
      })
    )
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Segmented
        options={[
          { value: "lift", label: "Lift" },
          { value: "run", label: "Run" },
          ...(Object.keys(CARDIO) as CardioActivity[]).map((k) => ({ value: k, label: CARDIO[k].label })),
        ]}
        value={mode}
        onChange={setMode}
      />
      {mode === "lift" ? (
        <>
          <Recents label="Recent lifts" items={recent.map((r) => ({ key: r.exercise, label: r.exercise }))} onPick={pick} />
          <TextInput value={exercise} onChange={(e) => setExercise(e.target.value)} placeholder="Exercise" aria-label="Exercise" />
          <div className="flex gap-2">
            <UnitInput unit="sets" value={sets} onChange={(e) => setSets(e.target.value)} inputMode="numeric" aria-label="Sets" />
            <UnitInput unit="reps" value={reps} onChange={(e) => setReps(e.target.value)} inputMode="numeric" aria-label="Reps" />
            <NumberInput
              value={unit === "bodyweight" ? "" : weight}
              onChange={(e) => setWeight(e.target.value)}
              disabled={unit === "bodyweight"}
              placeholder={unit === "bodyweight" ? "BW" : "Weight"}
              aria-label="Weight"
              className="flex-1"
            />
            <UnitToggle
              label="Unit"
              options={[{ value: "lbs", label: "lbs" }, { value: "kg", label: "kg" }, { value: "bodyweight", label: "BW" }] as const}
              value={unit}
              onChange={setUnit}
            />
          </div>
        </>
      ) : (
        <div className="flex gap-2">
          {mode === "swim" ? (
            <>
              <NumberInput value={miles} onChange={(e) => setMiles(e.target.value)} placeholder="Distance" aria-label={`Distance in ${swimUnit === "yd" ? "yards" : "meters"}`} className="flex-1" />
              <UnitToggle label="Unit" options={[{ value: "yd", label: "yd" }, { value: "m", label: "m" }] as const} value={swimUnit} onChange={setSwimUnit} />
            </>
          ) : (
            <UnitInput unit="mi" value={miles} onChange={(e) => setMiles(e.target.value)} aria-label="Miles" />
          )}
          <UnitInput unit="min" value={minutes} onChange={(e) => setMinutes(e.target.value)} aria-label="Minutes" />
        </div>
      )}
      <ErrorText>{error}</ErrorText>
      <Finish ctx={ctx} date={date} setDate={setDate} busy={busy}>
        Save
      </Finish>
      {onProgram && (
        <button type="button" onClick={onProgram} className="cursor-pointer self-center py-1 text-sm text-neutral-500 dark:text-neutral-400">
          Back to your program
        </button>
      )}
    </form>
  )
}

/* --------------------------------------------------------------- Journal */

const MOODS = ["happy", "motivated", "neutral", "tired", "stressed", "anxious", "sad", "angry"] as const

export function JournalForm({ ctx }: FormProps) {
  const [entry, setEntry] = React.useState("")
  const [mood, setMood] = React.useState<(typeof MOODS)[number] | null>(null)
  const [date, setDate] = React.useState(ctx.today)
  const { busy, error, setError, run } = useSave(ctx)

  function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!entry.trim()) return setError("Write something first.")
    run(() =>
      ctx.supabase.from("journal").insert({
        user_id: ctx.userId,
        workspace: ctx.workspace,
        date,
        title: null,
        entry: entry.trim(),
        mood,
      })
    )
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <TextArea value={entry} onChange={(e) => setEntry(e.target.value)} placeholder="How was today?" aria-label="Entry" className="min-h-40" />
      <Stepper
        placeholder="Mood"
        options={MOODS.map((m) => ({ value: m, label: m[0].toUpperCase() + m.slice(1) }))}
        value={mood}
        onChange={setMood}
      />
      <ErrorText>{error}</ErrorText>
      <Finish ctx={ctx} date={date} setDate={setDate} busy={busy}>
        Save
      </Finish>
    </form>
  )
}

/* ----------------------------------------------------------------- Sleep */

export function SleepForm({ ctx }: FormProps) {
  const [hours, setHours] = React.useState("")
  const [minutes, setMinutes] = React.useState("")
  const [score, setScore] = React.useState("")
  const [date, setDate] = React.useState(ctx.today)
  const { busy, error, setError, run } = useSave(ctx)

  function submit(e: React.FormEvent) {
    e.preventDefault()
    const h = toNumber(hours) ?? 0
    const m = toNumber(minutes) ?? 0
    const total = h + m / 60
    const s = toNumber(score)
    if (total <= 0 && s === null) return setError("Enter how long you slept or your score.")
    if (total > 24) return setError("That's more than 24 hours.")
    if (s !== null && (s < 0 || s > 100)) return setError("Score should be 0–100.")
    run(() =>
      ctx.supabase.from("sleep").upsert(
        {
          user_id: ctx.userId,
          workspace: ctx.workspace,
          date,
          hours: total > 0 ? Math.round(total * 100) / 100 : null,
          score: s === null ? null : Math.round(s),
        },
        // One entry per night: logging the same date again replaces it.
        { onConflict: "user_id,workspace,date" }
      )
    )
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <div className="flex gap-2">
        <UnitInput unit="hr" value={hours} onChange={(e) => setHours(e.target.value)} inputMode="numeric" aria-label="Hours" className="[&_input]:h-16 [&_input]:text-3xl [&_input]:font-medium" />
        <UnitInput unit="min" value={minutes} onChange={(e) => setMinutes(e.target.value)} inputMode="numeric" aria-label="Minutes" className="[&_input]:h-16 [&_input]:text-3xl [&_input]:font-medium" />
      </div>
      <More label="Sleep score">
        <UnitInput unit="/ 100" value={score} onChange={(e) => setScore(e.target.value)} inputMode="numeric" aria-label="Sleep score" />
      </More>
      <ErrorText>{error}</ErrorText>
      {/* The date is the morning you woke up; saving it again replaces it. */}
      <Finish ctx={ctx} date={date} setDate={setDate} busy={busy}>
        Save
      </Finish>
    </form>
  )
}

/* ---------------------------------------------------------------- Weight */

export function WeightForm({ ctx }: FormProps) {
  const [weight, setWeight] = React.useState("")
  const [unit, setUnit] = React.useState<"lbs" | "kg">("lbs")
  const [date, setDate] = React.useState(ctx.today)
  const [last, setLast] = React.useState<{ weight: number; date: string } | null>(null)
  const { busy, error, setError, run } = useSave(ctx)

  React.useEffect(() => {
    let cancelled = false
    ctx.supabase
      .from("personal_weight")
      .select("weight, unit, date")
      .eq("workspace", ctx.workspace)
      .not("weight", "is", null)
      .order("date", { ascending: false })
      .limit(1)
      .maybeSingle()
      .then(({ data }) => {
        if (cancelled || !data) return
        setLast({ weight: Number(data.weight), date: data.date as string })
        if (data.unit === "kg") setUnit("kg")
      })
    return () => {
      cancelled = true
    }
  }, [ctx.supabase, ctx.workspace])

  function submit(e: React.FormEvent) {
    e.preventDefault()
    const w = toNumber(weight)
    if (!w || w <= 0) return setError("Enter your weight.")
    run(() =>
      ctx.supabase.from("personal_weight").insert({
        user_id: ctx.userId,
        workspace: ctx.workspace,
        date,
        weight: w,
        unit,
      })
    )
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      {/* Last weigh-in shows as the placeholder, so there's a number to beat. */}
      <BigNumber
        label="Weight"
        value={weight}
        onChange={setWeight}
        placeholder={last ? String(last.weight) : "165"}
        suffix={<UnitToggle label="Unit" options={[{ value: "lbs", label: "lbs" }, { value: "kg", label: "kg" }] as const} value={unit} onChange={setUnit} />}
      />
      <ErrorText>{error}</ErrorText>
      <Finish ctx={ctx} date={date} setDate={setDate} busy={busy}>
        Save
      </Finish>
    </form>
  )
}

/* ------------------------------------------------------------- Nutrition */

type Meal = "breakfast" | "lunch" | "dinner" | "snack" | "drink"
type Macros = { calories: number | null; protein: number | null; carbs: number | null; fat: number | null; fiber: number | null; sugar?: number | null }

/**
 * The meals logged most often, offered in the arrow picker. Picking one
 * fills in the name and numbers: the last time it was logged under exactly
 * this name if there is one (so a corrected entry sticks), otherwise the
 * built-in numbers below.
 */
const USUAL_MEALS = {
  // Estimate: 2 plain bagels (~270 cal each), 1 medium banana,
  // 2 tbsp peanut butter.
  "2 bagels with banana and peanut butter": { calories: 835, protein: 28, carbs: 140, fat: 19, fiber: 10, sugar: 29 },
  // Not known yet: fills in the name only until it's logged once.
  "JIU Bowl": null,
} satisfies Record<string, Macros | null>
type UsualMeal = keyof typeof USUAL_MEALS
const USUAL_NAMES = Object.keys(USUAL_MEALS) as UsualMeal[]

type RecentMeal = { food_name: string; meal_type: string | null } & Macros

function mealForNow(): Meal {
  const h = new Date().getHours()
  return h < 11 ? "breakfast" : h < 16 ? "lunch" : h < 21 ? "dinner" : "snack"
}

// Phone photos are often 5–12MB; shrink before uploading so analysis is fast
// and cheap. Same approach as the old dashboard's meal snap.
async function downscale(file: File, maxDim = 1280): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file)
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement("canvas")
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const context = canvas.getContext("2d")
    if (!context) return file
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    return await new Promise((resolve) => canvas.toBlob((blob) => resolve(blob ?? file), "image/jpeg", 0.85))
  } catch {
    return file
  }
}

type Estimate = {
  food_name: string
  calories: number
  protein: number
  carbs: number
  fat: number
  fiber: number
  sugar?: number
  portion_size: string
  notes: string
}

export function NutritionForm({ ctx }: FormProps) {
  const [food, setFood] = React.useState("")
  // No picker for this: it's set from the time of day and saved quietly.
  const [meal] = React.useState<Meal>(mealForNow)
  const [calories, setCalories] = React.useState("")
  const [protein, setProtein] = React.useState("")
  const [carbs, setCarbs] = React.useState("")
  const [fat, setFat] = React.useState("")
  const [fiber, setFiber] = React.useState("")
  const [sugar, setSugar] = React.useState("")
  const [portion, setPortion] = React.useState<string | null>(null)
  const [aiNote, setAiNote] = React.useState<string | null>(null)
  const [date, setDate] = React.useState(ctx.today)
  const [recent, setRecent] = React.useState<RecentMeal[]>([])
  const [preview, setPreview] = React.useState<string | null>(null)
  const [analyzing, setAnalyzing] = React.useState(false)
  const retakeInput = React.useRef<HTMLInputElement>(null)
  // The last photo (already shrunk), so "Describe it" can re-estimate without a retake.
  const lastPhoto = React.useRef<Blob | null>(null)
  const [fixOpen, setFixOpen] = React.useState(false)
  const [correction, setCorrection] = React.useState("")
  const { busy, error, setError, run } = useSave(ctx)

  React.useEffect(() => {
    let cancelled = false
    ctx.supabase
      .from("nutrition")
      // "*" so this still works before the sugar column exists.
      .select("*")
      .eq("workspace", ctx.workspace)
      // Only the usual meals: the latest entry of each, for its numbers.
      .in("food_name", USUAL_NAMES)
      .order("date", { ascending: false })
      .limit(20)
      .then(({ data }) => {
        if (cancelled || !data) return
        const seen = new Map<string, RecentMeal>()
        for (const row of data as RecentMeal[]) if (!seen.has(row.food_name)) seen.set(row.food_name, row)
        setRecent([...seen.values()])
      })
    return () => {
      cancelled = true
    }
  }, [ctx.supabase, ctx.workspace])

  /**
   * New photo: shrink it, show it, estimate. Or, with `fix`, re-estimate the
   * last photo using the user's correction ("half portion", "no rice").
   */
  const analyze = React.useCallback(
    async (file: File | null, fix?: { correction: string; previous: string }) => {
      if (file) {
        setPreview((old) => {
          if (old) URL.revokeObjectURL(old)
          return URL.createObjectURL(file)
        })
        lastPhoto.current = null
      }
      setAnalyzing(true)
      setError(null)
      // The estimate level ("low", "middle", "high") is set once in Settings.
      const { data: settings } = await ctx.supabase.from("user_settings").select("estimate_level").maybeSingle()
      if (file) lastPhoto.current = await downscale(file)
      if (!lastPhoto.current) {
        setAnalyzing(false)
        return setError("Take a photo first.")
      }
      const body = new FormData()
      body.append("image", lastPhoto.current, "meal.jpg")
      body.append("name", "")
      body.append("details", "")
      body.append("estimate", (settings?.estimate_level as string | undefined) ?? "low")
      if (fix) {
        body.append("correction", fix.correction)
        body.append("previous", fix.previous)
      }
      try {
        const res = await fetch("/api/analyze-meal", { method: "POST", body })
        const json = await res.json()
        if (!res.ok) throw new Error(json.error ?? "Couldn't read that photo.")
        const e = json as Estimate
        setFood(e.food_name)
        setCalories(String(Math.round(e.calories)))
        setProtein(String(e.protein))
        setCarbs(String(e.carbs))
        setFat(String(e.fat))
        setFiber(String(e.fiber))
        setSugar(e.sugar != null ? String(e.sugar) : "")
        setPortion(e.portion_size || null)
        setAiNote(e.notes || null)
        // A fresh estimate closes the fix box.
        setFixOpen(false)
        setCorrection("")
      } catch (err) {
        setError(err instanceof Error ? err.message : "Couldn't read that photo.")
      } finally {
        setAnalyzing(false)
      }
    },
    [ctx.supabase, setError]
  )

  // A photo taken straight from the + menu arrives here.
  const handled = React.useRef<File | null>(null)
  React.useEffect(() => {
    const photo = ctx.mealPhoto
    if (!photo || handled.current === photo) return
    handled.current = photo
    void analyze(photo)
  }, [ctx.mealPhoto, analyze])

  /** From the arrow picker: a usual meal, or null to clear it again. */
  function pickUsual(name: UsualMeal | null) {
    const r: Macros | null | undefined = name ? (recent.find((x) => x.food_name === name) ?? USUAL_MEALS[name]) : undefined
    const text = (n: number | null | undefined) => (n != null ? String(n) : "")
    setFood(name ?? "")
    setCalories(r?.calories != null ? String(Math.round(r.calories)) : "")
    setProtein(text(r?.protein))
    setCarbs(text(r?.carbs))
    setFat(text(r?.fat))
    setFiber(text(r?.fiber))
    setSugar(text(r?.sugar))
    setPortion(null)
    setAiNote(null)
  }


  function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!food.trim()) return setError("What did you eat?")
    const cal = toNumber(calories)
    run(() =>
      ctx.supabase.from("nutrition").insert({
        user_id: ctx.userId,
        workspace: ctx.workspace,
        date,
        meal_type: meal,
        food_name: food.trim(),
        calories: cal === null ? null : Math.round(cal),
        protein: toNumber(protein),
        carbs: toNumber(carbs),
        fat: toNumber(fat),
        fiber: toNumber(fiber),
        // Only sent when there is one, so meals still save before the
        // sugar column has been added.
        ...(toNumber(sugar) !== null ? { sugar: toNumber(sugar) } : {}),
        portion_size: portion,
        notes: aiNote,
      })
    )
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      {/* Photo: tap to (re)take; the AI fills in the fields below. */}
      <input
        ref={retakeInput}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ""
          if (file) void analyze(file)
        }}
      />
      <button
        type="button"
        onClick={() => retakeInput.current?.click()}
        disabled={analyzing}
        className="relative flex min-h-14 w-full cursor-pointer items-center gap-3 overflow-hidden rounded-2xl bg-neutral-100 p-2 text-left dark:bg-white/[0.06]"
      >
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element -- local blob preview
          <img src={preview} alt="Your meal" className="size-16 shrink-0 rounded-lg object-cover" />
        ) : (
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-[#318E63] text-white">
            <Camera className="size-5" />
          </span>
        )}
        <span className="flex-1 text-[15px] text-neutral-900 dark:text-neutral-100">
          {analyzing ? (
            <span className="flex items-center gap-2">
              <Loader2 className="size-4 animate-spin" /> Estimating calories…
            </span>
          ) : preview ? (
            <>
              Estimated from your photo
              <span className="block text-sm text-neutral-500 dark:text-neutral-400">Check the numbers below</span>
            </>
          ) : (
            "Take a photo of your meal"
          )}
        </span>
      </button>
      {/* After an estimate: easy ways to fix it if the AI got it wrong. */}
      {preview && !analyzing && food && (
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <span className="mr-auto text-sm text-neutral-500 dark:text-neutral-400">Not right?</span>
            <button
              type="button"
              onClick={() => retakeInput.current?.click()}
              className="flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-neutral-100 px-3 text-sm text-neutral-800 active:bg-neutral-200 dark:bg-white/[0.06] dark:text-neutral-200 dark:active:bg-white/10"
            >
              <Camera className="size-4" />
              Retake photo
            </button>
            <button
              type="button"
              onClick={() => setFixOpen((o) => !o)}
              aria-expanded={fixOpen}
              className={cn(
                "flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-3 text-sm",
                fixOpen
                  ? "bg-[#318E63] text-white"
                  : "bg-neutral-100 text-neutral-800 active:bg-neutral-200 dark:bg-white/[0.06] dark:text-neutral-200 dark:active:bg-white/10"
              )}
            >
              <MessageSquareText className="size-4" />
              Describe it
            </button>
          </div>
          {fixOpen && (
            <div className="flex flex-col gap-2 rounded-2xl bg-neutral-100 p-3 dark:bg-white/[0.06]">
              <TextArea
                value={correction}
                onChange={(e) => setCorrection(e.target.value)}
                rows={2}
                placeholder="What's off? e.g. half portion, no rice, it's turkey not chicken"
                className="min-h-20 bg-white dark:bg-black/30"
              />
              <button
                type="button"
                disabled={!correction.trim()}
                onClick={() =>
                  analyze(null, {
                    correction: correction.trim(),
                    previous: `${food}, ${calories || "?"} cal, ${protein || "?"}g protein`,
                  })
                }
                className="h-10 cursor-pointer rounded-lg bg-[#318E63] text-[15px] font-medium text-white disabled:opacity-40"
              >
                Re-estimate
              </button>
            </div>
          )}
        </div>
      )}
      {!preview && (
        <Stepper
          placeholder="Usual meals"
          options={USUAL_NAMES.map((m) => ({ value: m, label: m }))}
          // Shows the meal while the name box still holds it; typing
          // something else puts the picker back on "Usual meals".
          value={(USUAL_NAMES as string[]).includes(food) ? (food as UsualMeal) : null}
          onChange={pickUsual}
        />
      )}
      <TextInput value={food} onChange={(e) => setFood(e.target.value)} placeholder="What did you eat?" aria-label="Food" />
      {portion && <p className="-mt-2 px-1 text-[13px] text-neutral-500 dark:text-neutral-400">{portion}</p>}
      <div className="flex gap-2">
        <UnitInput unit="cal" value={calories} onChange={(e) => setCalories(e.target.value)} inputMode="numeric" aria-label="Calories" />
        <UnitInput unit="g protein" value={protein} onChange={(e) => setProtein(e.target.value)} aria-label="Protein" className="[&_input]:pr-24" />
      </div>
      <More label="Carbs, fat, fiber, sugar">
        <div className="grid grid-cols-2 gap-2">
          <UnitInput unit="g carbs" value={carbs} onChange={(e) => setCarbs(e.target.value)} aria-label="Carbs" className="[&_input]:pr-[4.5rem]" />
          <UnitInput unit="g fat" value={fat} onChange={(e) => setFat(e.target.value)} aria-label="Fat" className="[&_input]:pr-14" />
          <UnitInput unit="g fiber" value={fiber} onChange={(e) => setFiber(e.target.value)} aria-label="Fiber" className="[&_input]:pr-16" />
          <UnitInput unit="g sugar" value={sugar} onChange={(e) => setSugar(e.target.value)} aria-label="Sugar" className="[&_input]:pr-[4.5rem]" />
        </div>
      </More>
      {aiNote && <p className="px-1 text-[13px] text-neutral-500 dark:text-neutral-400">{aiNote}</p>}
      <ErrorText>{error}</ErrorText>
      <Finish ctx={ctx} date={date} setDate={setDate} busy={busy} disabled={analyzing}>
        Save
      </Finish>
    </form>
  )
}

/* ------------------------------------------------------------ Supplement */

type Stack = { id: string; name: string; dose: number | null; unit: string | null }
const UNITS = ["mg", "g", "mcg", "IU", "ml", "capsule", "tablet", "scoop", "serving"] as const

export function SupplementForm({ ctx }: FormProps) {
  const { prefs } = usePrefs()
  const [stack, setStack] = React.useState<Stack[]>([])
  // Today's log ids per supplement name, so a second tap can undo one.
  const [takenToday, setTakenToday] = React.useState<Map<string, string[]>>(new Map())
  const [ready, setReady] = React.useState<boolean | null>(null)
  const [name, setName] = React.useState("")
  const [dose, setDose] = React.useState("")
  const [unit, setUnit] = React.useState<(typeof UNITS)[number] | null>(null)
  const [saveToStack, setSaveToStack] = React.useState(true)
  const { busy, error, setError, run } = useSave(ctx)

  React.useEffect(() => {
    let cancelled = false
    Promise.all([
      ctx.supabase
        .from("supplements")
        .select("id, name, dose, unit")
        .eq("workspace", ctx.workspace)
        .eq("is_active", true)
        .order("position", { ascending: true }),
      ctx.supabase.from("supplement_logs").select("id, name").eq("workspace", ctx.workspace).eq("date", ctx.today),
    ]).then(([s, logs]) => {
      if (cancelled) return
      if (s.error && missingTable(s.error.message)) return setReady(false)
      setReady(true)
      setStack(((s.data ?? []) as Stack[]).map((x) => ({ ...x, dose: x.dose == null ? null : Number(x.dose) })))
      const taken = new Map<string, string[]>()
      for (const l of (logs.data ?? []) as { id: string; name: string }[]) taken.set(l.name, [...(taken.get(l.name) ?? []), l.id])
      setTakenToday(taken)
    })
    return () => {
      cancelled = true
    }
  }, [ctx.supabase, ctx.workspace, ctx.today])

  async function logOne(item: { id?: string; name: string; dose: number | null; unit: string | null }) {
    const { data, error: err } = await ctx.supabase.from("supplement_logs").insert({
      user_id: ctx.userId,
      workspace: ctx.workspace,
      supplement_id: item.id ?? null,
      name: item.name,
      dose: item.dose,
      unit: item.unit,
      date: ctx.today,
    }).select("id").single()
    return { err, id: (data?.id as string | undefined) ?? null }
  }

  /** Tap to log today's dose; tap a checked one to take it back off. */
  async function tapStack(item: Stack) {
    setError(null)
    const ids = takenToday.get(item.name) ?? []
    if (ids.length) {
      const { error: err } = await ctx.supabase.from("supplement_logs").delete().eq("id", ids[ids.length - 1])
      if (err) return setError(err.message)
      setTakenToday((prev) => new Map(prev).set(item.name, ids.slice(0, -1)))
      return
    }
    const { err, id } = await logOne(item)
    if (err) return setError(err.message)
    setTakenToday((prev) => new Map(prev).set(item.name, id ? [id] : ["?"]))
  }

  function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim()) return setError("Which supplement?")
    const item = { name: name.trim(), dose: toNumber(dose), unit }
    run(async () => {
      let id: string | undefined
      if (saveToStack && !stack.some((s) => s.name.toLowerCase() === item.name.toLowerCase())) {
        const res = await ctx.supabase
          .from("supplements")
          .insert({ user_id: ctx.userId, workspace: ctx.workspace, ...item, position: stack.length })
          .select("id")
          .single()
        if (res.error) return { error: res.error }
        id = res.data.id as string
      }
      const { err } = await logOne({ ...item, id })
      return { error: err }
    })
  }

  if (ready === false) {
    return (
      <p className="text-sm text-neutral-500 dark:text-neutral-400">
        Supplements aren&apos;t set up yet. Run the supplements SQL in Supabase, then come back.
      </p>
    )
  }

  const other = (
    <div className="flex flex-col gap-3">
      <TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder="Supplement, e.g. Creatine" aria-label="Name" />
      <NumberInput value={dose} onChange={(e) => setDose(e.target.value)} placeholder="Dose (optional)" aria-label="Dose" />
      <Stepper placeholder="Unit" options={UNITS.map((u) => ({ value: u, label: u }))} value={unit} onChange={setUnit} />
      <label className="flex min-h-11 items-center gap-3 px-1 text-sm text-neutral-600 dark:text-neutral-300">
        <input type="checkbox" checked={saveToStack} onChange={(e) => setSaveToStack(e.target.checked)} className="size-5 accent-[#318E63]" />
        Keep it in my stack
      </label>
      <SaveButton busy={busy} className="mt-0">Log it</SaveButton>
    </div>
  )

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      {/* Due today first; ones scheduled for other days sit below, faded,
          but can still be logged. Tap a checked one to undo it. */}
      {[
        { label: "Due today", items: stack.filter((s) => supplementDue(prefs, s.id, ctx.today)), faded: false },
        { label: "Other days", items: stack.filter((s) => !supplementDue(prefs, s.id, ctx.today)), faded: true },
      ]
        .filter((g) => g.items.length > 0)
        .map((g) => (
          // No heading: due-today comes first, the faded other-days list after.
          <div key={g.label} className="flex flex-col gap-1.5">
            <ul className="overflow-hidden rounded-2xl bg-neutral-100 dark:bg-white/[0.06]">
              {g.items.map((s) => {
                const taken = (takenToday.get(s.name)?.length ?? 0) > 0
                const days = supplementSchedule(prefs, s.id)
                return (
                  <li key={s.id} className="border-t border-white first:border-t-0 dark:border-black/40">
                    <button
                      type="button"
                      onClick={() => tapStack(s)}
                      aria-pressed={taken}
                      className={cn("flex min-h-12 w-full cursor-pointer items-center gap-3 px-4 text-left", g.faded && !taken && "opacity-55")}
                    >
                      <span className={cn("flex size-5 items-center justify-center rounded-full border-[1.5px]", taken ? "border-[#318E63] bg-[#318E63] text-white" : "border-neutral-400 dark:border-neutral-600")}>
                        {taken && <Check className="size-3" strokeWidth={3} />}
                      </span>
                      <span className="flex-1 text-[15px] text-neutral-900 dark:text-neutral-100">
                        {s.name}
                        {days && <span className="block text-xs text-neutral-500 dark:text-neutral-400">{scheduleLabel(days)}</span>}
                      </span>
                      <span className="text-sm text-neutral-500 dark:text-neutral-400">{s.dose != null ? `${s.dose} ${s.unit ?? ""}` : ""}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
      {/* With a stack, logging is one tap above; a new one folds away. */}
      {stack.length > 0 ? (
        <More label="Something else">{other}</More>
      ) : (
        other
      )}
      <ErrorText>{error}</ErrorText>
    </form>
  )
}

/* ----------------------------------------------------------------- Notes */

export function NotesForm({ ctx }: FormProps) {
  const [content, setContent] = React.useState<string | null>(null)
  const { busy, error, run } = useSave(ctx)

  React.useEffect(() => {
    let cancelled = false
    ctx.supabase
      .from("notes")
      .select("content")
      .eq("workspace", ctx.workspace)
      .maybeSingle()
      .then(({ data }) => {
        if (!cancelled) setContent((data?.content as string | undefined) ?? "")
      })
    return () => {
      cancelled = true
    }
  }, [ctx.supabase, ctx.workspace])

  function submit(e: React.FormEvent) {
    e.preventDefault()
    run(() =>
      ctx.supabase.from("notes").upsert(
        { user_id: ctx.userId, workspace: ctx.workspace, content: content ?? "", updated_at: new Date().toISOString() },
        { onConflict: "user_id,workspace" }
      )
    )
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <TextArea
        value={content ?? ""}
        onChange={(e) => setContent(e.target.value)}
        disabled={content === null}
        placeholder={content === null ? "Loading…" : "Jot anything down"}
        className="min-h-60"
      />
      <ErrorText>{error}</ErrorText>
      <SaveButton busy={busy} disabled={content === null}>Save</SaveButton>
    </form>
  )
}

/* ------------------------------------------------------------------ Task */

type Todo = { id: string; text: string; done: boolean }

type Repeat = "once" | "daily" | "days"
const WEEKDAY_LETTERS = ["S", "M", "T", "W", "T", "F", "S"]

export function TaskForm({ ctx }: FormProps) {
  const { habits, addHabit, removeHabit } = useHabits()
  const [text, setText] = React.useState("")
  const [repeat, setRepeat] = React.useState<Repeat>("once")
  const [days, setDays] = React.useState<number[]>([])
  const [todos, setTodos] = React.useState<Todo[]>([])
  const [error, setError] = React.useState<string | null>(null)
  const [saving, setSaving] = React.useState(false)

  React.useEffect(() => {
    let cancelled = false
    ctx.supabase
      .from("todos")
      .select("id, text, done")
      .eq("workspace", ctx.workspace)
      .order("created_at", { ascending: true })
      .then(({ data }) => {
        if (!cancelled) setTodos((data ?? []) as Todo[])
      })
    return () => {
      cancelled = true
    }
  }, [ctx.supabase, ctx.workspace])

  function toggleDay(d: number) {
    setDays((prev) => (prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d].sort()))
  }

  async function add(e: React.FormEvent) {
    e.preventDefault()
    const value = text.trim()
    if (!value) return setError("What's the task?")
    if (repeat === "days" && days.length === 0) return setError("Pick at least one day.")
    setError(null)
    setSaving(true)

    if (repeat === "once") {
      // One-off: a plain to-do.
      const { data, error: err } = await ctx.supabase
        .from("todos")
        .insert({ user_id: ctx.userId, workspace: ctx.workspace, text: value, done: false })
        .select("id, text, done")
        .single()
      setSaving(false)
      if (err) return setError(err.message)
      setTodos((prev) => [...prev, data as Todo])
    } else {
      // Repeating: becomes a habit, so it shows in Daily Habits on the days it's due.
      const err = await addHabit(value, "listtodo", repeat === "days" && days.length < 7 ? days : null)
      setSaving(false)
      if (err) return setError(err)
    }
    setText("")
  }

  async function toggle(todo: Todo) {
    setTodos((prev) => prev.map((t) => (t.id === todo.id ? { ...t, done: !t.done } : t)))
    const { error: err } = await ctx.supabase.from("todos").update({ done: !todo.done }).eq("id", todo.id)
    if (err) {
      setError(err.message)
      setTodos((prev) => prev.map((t) => (t.id === todo.id ? todo : t)))
    }
  }

  const open = todos.filter((t) => !t.done)
  const finished = todos.filter((t) => t.done).slice(-5)

  return (
    <div className="flex flex-col gap-5">
      <form onSubmit={add} className="flex flex-col gap-4">
        <TextInput value={text} onChange={(e) => setText(e.target.value)} placeholder="Add a task" aria-label="Task" />
        <Segmented
            options={[
              { value: "once", label: "Once" },
              { value: "daily", label: "Every day" },
              { value: "days", label: "Certain days" },
            ] as const}
            value={repeat}
            onChange={setRepeat}
          />
        {repeat === "days" && (
          <div className="flex justify-between gap-1.5" role="group" aria-label="Days of the week">
            {WEEKDAY_LETTERS.map((letter, d) => (
              <button
                key={d}
                type="button"
                onClick={() => toggleDay(d)}
                aria-pressed={days.includes(d)}
                aria-label={WEEKDAY_SHORT[d]}
                className={cn(
                  "flex size-11 cursor-pointer items-center justify-center rounded-full text-sm font-medium transition-colors",
                  days.includes(d)
                    ? "bg-[#318E63] text-white"
                    : "bg-neutral-100 text-neutral-700 dark:bg-white/[0.06] dark:text-neutral-300"
                )}
              >
                {letter}
              </button>
            ))}
          </div>
        )}
        <ErrorText>{error}</ErrorText>
        <SaveButton busy={saving}>Add</SaveButton>
      </form>

      {habits.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <span className="px-1 text-[13px] text-neutral-500 dark:text-neutral-400">Repeating</span>
          <ul className="overflow-hidden rounded-2xl bg-neutral-100 dark:bg-white/[0.06]">
            {habits.map((h) => (
              <li key={h.id} className="flex min-h-12 items-center gap-3 border-t border-white px-4 first:border-t-0 dark:border-black/40">
                <Repeat2 className="size-4 shrink-0 text-neutral-400" />
                <span className="min-w-0 flex-1 truncate text-[15px] text-neutral-900 dark:text-neutral-100">{h.name}</span>
                <span className="shrink-0 text-xs text-neutral-500 dark:text-neutral-400">{scheduleLabel(h.days)}</span>
                <button
                  type="button"
                  onClick={() => removeHabit(h.id)}
                  aria-label={`Remove ${h.name}`}
                  className="-mr-2 flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-neutral-400 active:bg-neutral-200 dark:active:bg-white/10"
                >
                  <X className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {[...open, ...finished].length > 0 && (
        <div className="flex flex-col gap-1.5">
          <span className="px-1 text-[13px] text-neutral-500 dark:text-neutral-400">To-do</span>
          <ul className="overflow-hidden rounded-2xl bg-neutral-100 dark:bg-white/[0.06]">
            {[...open, ...finished].map((t) => (
              <li key={t.id} className="border-t border-white first:border-t-0 dark:border-black/40">
                <button type="button" onClick={() => toggle(t)} className="flex min-h-12 w-full cursor-pointer items-center gap-3 px-4 text-left">
                  <span className={cn("flex size-5 shrink-0 items-center justify-center rounded-full border-[1.5px]", t.done ? "border-[#318E63] bg-[#318E63] text-white" : "border-neutral-400 dark:border-neutral-600")}>
                    {t.done && <Check className="size-3" strokeWidth={3} />}
                  </span>
                  <span className={cn("text-[15px]", t.done ? "text-neutral-400 line-through dark:text-neutral-500" : "text-neutral-900 dark:text-neutral-100")}>
                    {t.text}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <button type="button" onClick={ctx.done} className="chip h-12 cursor-pointer rounded-full text-base text-neutral-900 transition-transform active:scale-[0.98] dark:text-neutral-100">
        Done
      </button>
    </div>
  )
}

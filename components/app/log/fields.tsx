"use client"

import * as React from "react"
import { CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, History } from "lucide-react"

import { cn } from "@/lib/utils"

/* Form pieces for the + loggers (and the Trends editors). 16px text
   everywhere so iOS doesn't zoom. Soft, rounded, smoky fields with a faint
   rim, after the style reference; one glossy green button to finish. */

const inputClass =
  "h-12 w-full min-w-0 appearance-none rounded-2xl bg-neutral-100 px-4 text-base text-neutral-900 outline-none placeholder:text-neutral-400 focus:ring-2 focus:ring-[#318E63]/60 disabled:opacity-50 dark:bg-white/[0.06] dark:text-neutral-100 dark:shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)] dark:placeholder:text-neutral-500"

export function Field({
  label,
  hint,
  children,
}: {
  label: string
  hint?: string
  children: React.ReactNode
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1.5">
      <span className="flex items-baseline justify-between px-1 text-[13px] text-neutral-500 dark:text-neutral-400">
        {label}
        {hint && <span className="text-xs">{hint}</span>}
      </span>
      {children}
    </label>
  )
}

/**
 * Like Field, but for a set of buttons (chips). A <label> would attach
 * itself to the first chip, so tapping the label text would select it.
 */
export function FieldGroup({ label, children }: { label: string; children: React.ReactNode }) {
  const id = React.useId()
  return (
    <div role="group" aria-labelledby={id} className="flex flex-col gap-1.5">
      <span id={id} className="px-1 text-[13px] text-neutral-500 dark:text-neutral-400">
        {label}
      </span>
      {children}
    </div>
  )
}

export function TextInput(props: React.ComponentProps<"input">) {
  return <input {...props} className={cn(inputClass, props.className)} />
}

export function NumberInput(props: React.ComponentProps<"input">) {
  return <TextInput inputMode="decimal" type="text" autoComplete="off" {...props} />
}

/**
 * A number box with its unit written faintly inside on the right ("3 sets"),
 * so a row of boxes needs no labels above it.
 */
export function UnitInput({ unit, className, ...props }: React.ComponentProps<"input"> & { unit: string }) {
  return (
    <div className={cn("relative min-w-0 flex-1", className)}>
      <NumberInput {...props} aria-label={props["aria-label"] ?? unit} className="pr-12" />
      <span className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-sm text-neutral-400 dark:text-neutral-500">
        {unit}
      </span>
    </div>
  )
}

export function TextArea(props: React.ComponentProps<"textarea">) {
  return (
    <textarea
      {...props}
      className={cn(inputClass, "h-auto min-h-32 resize-none py-3 leading-relaxed", props.className)}
    />
  )
}

/**
 * The one number that matters on a form (amount, weight), big, with an
 * optional unit inside it on the right.
 */
export function BigNumber({
  value,
  onChange,
  placeholder,
  prefix,
  suffix,
  label,
}: {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  prefix?: string
  suffix?: React.ReactNode
  label: string
}) {
  return (
    <div className="relative">
      {prefix && (
        <span className="pointer-events-none absolute top-1/2 left-5 -translate-y-1/2 text-2xl text-neutral-500">{prefix}</span>
      )}
      <NumberInput
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={label}
        className={cn("h-16 text-3xl font-medium tabular-nums", prefix ? "pl-10" : "pl-5", suffix && "pr-24")}
      />
      {suffix && <span className="absolute top-1/2 right-2 -translate-y-1/2">{suffix}</span>}
    </div>
  )
}

const chipClass = (on: boolean) =>
  cn(
    "h-10 shrink-0 cursor-pointer rounded-full border px-4 text-sm whitespace-nowrap transition-colors",
    on ? "gloss" : "chip text-neutral-700 dark:text-neutral-300"
  )

/** Pick one of a few options; they wrap onto more lines, never scroll. */
export function Choice<T extends string>({
  options,
  value,
  onChange,
  className,
  label,
}: {
  options: readonly { value: T; label: string }[]
  value: T | null
  onChange: (value: T) => void
  className?: string
  /** Read out for the group when there's no visible label. */
  label?: string
}) {
  return (
    <div role={label ? "group" : undefined} aria-label={label} className={cn("flex flex-wrap gap-2", className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          aria-pressed={value === o.value}
          className={chipClass(value === o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

/**
 * A box that opens into a tidy list underneath: one row per option, a
 * check on the current one. Rows are full width and tall enough for a
 * thumb, and nothing scrolls sideways.
 */
function MenuBox({
  label,
  muted,
  icon,
  value,
  rows,
  ariaLabel,
}: {
  /** What the closed box shows. */
  label: string
  /** Placeholder look, when nothing is picked yet. */
  muted: boolean
  icon?: React.ReactNode
  /** The current pick, shown on the right next to the arrow. */
  value?: string
  rows: { key: string; label: string; selected?: boolean; onPick: () => void }[]
  ariaLabel: string
}) {
  const [open, setOpen] = React.useState(false)
  const id = React.useId()
  return (
    <div className="flex flex-col">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls={id}
        aria-label={ariaLabel}
        className={cn(inputClass, "flex cursor-pointer items-center gap-2.5 text-left", open && "rounded-b-none")}
      >
        {icon}
        <span className={cn("min-w-0 flex-1 truncate", muted && "text-neutral-400 dark:text-neutral-500")}>{label}</span>
        {value && <span className="max-w-[60%] shrink-0 truncate text-neutral-900 dark:text-white">{value}</span>}
        <ChevronDown className={cn("size-4 shrink-0 text-neutral-400 transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <ul
          id={id}
          className="max-h-64 overflow-y-auto overscroll-contain rounded-b-2xl bg-neutral-100 dark:bg-white/[0.06] dark:shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)]"
        >
          {rows.map((r) => (
            <li key={r.key} className="border-t border-black/5 dark:border-white/[0.06]">
              <button
                type="button"
                onClick={() => {
                  r.onPick()
                  setOpen(false)
                }}
                aria-pressed={r.selected}
                className="flex min-h-12 w-full cursor-pointer items-center gap-3 px-4 text-left text-[15px] text-neutral-800 active:bg-black/5 dark:text-neutral-200 dark:active:bg-white/[0.06]"
              >
                <span className="min-w-0 flex-1 truncate">{r.label}</span>
                {r.selected && <Check className="size-4 shrink-0 text-neutral-900 dark:text-white" />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** How far (px) a swipe across the middle has to go to step. */
const STEP_SWIPE = 36

/**
 * Pick from a list one step at a time: ‹ arrows on the edges, the current
 * choice in the middle. Tap an arrow, or swipe the middle left/right, and
 * whatever lands in the middle is the pick; there's nothing to confirm.
 * The first stop is "none" (shows the placeholder), and it wraps around.
 */
export function Stepper<T extends string>({
  options,
  value,
  onChange,
  placeholder,
}: {
  options: readonly { value: T; label: string }[]
  value: T | null
  onChange: (value: T | null) => void
  /** What the "none" stop shows, and the arrows' names: "Mood". */
  placeholder: string
}) {
  // Stop 0 is "none"; stop i+1 is options[i].
  const stops = options.length + 1
  const at = value === null ? 0 : options.findIndex((o) => o.value === value) + 1
  const current = at > 0 ? options[at - 1] : null
  const [dir, setDir] = React.useState<1 | -1>(1)
  const [drag, setDrag] = React.useState(0)
  const start = React.useRef<{ x: number; id: number } | null>(null)

  const step = (by: 1 | -1) => {
    setDir(by)
    const next = (at + by + stops) % stops
    onChange(next === 0 ? null : options[next - 1].value)
  }

  return (
    <div
      role="group"
      aria-label={placeholder}
      // No fill: just the arrows and the pick, sitting on the sheet.
      className="flex h-12 w-full min-w-0 items-center gap-1 overflow-hidden text-base"
    >
      <button
        type="button"
        onClick={() => step(-1)}
        aria-label={`Previous ${placeholder.toLowerCase()}`}
        className="flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-neutral-400 active:bg-white/10 active:text-white"
      >
        <ChevronLeft className="size-5" />
      </button>
      {/* The middle: swipe it. touch-pan-y keeps the page's own up/down
          scrolling working while sideways drags are ours. */}
      <div
        className="flex min-w-0 flex-1 cursor-grab touch-pan-y flex-col items-center justify-center select-none active:cursor-grabbing"
        onPointerDown={(e) => {
          start.current = { x: e.clientX, id: e.pointerId }
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerMove={(e) => {
          if (start.current?.id === e.pointerId) setDrag(e.clientX - start.current.x)
        }}
        onPointerUp={(e) => {
          if (start.current?.id !== e.pointerId) return
          const dx = e.clientX - start.current.x
          start.current = null
          setDrag(0)
          // Swipe left brings in the next one, like turning a page.
          if (Math.abs(dx) >= STEP_SWIPE) step(dx < 0 ? 1 : -1)
        }}
        onPointerCancel={() => {
          start.current = null
          setDrag(0)
        }}
      >
        <span
          // Keyed so each new pick slides in from the side it came from.
          key={at}
          aria-live="polite"
          className="flex max-w-full flex-col items-center leading-tight animate-in fade-in-0 duration-200"
          style={{
            transform: drag ? `translateX(${Math.max(-60, Math.min(60, drag * 0.6))}px)` : undefined,
            opacity: drag ? 1 - Math.min(0.6, Math.abs(drag) / 120) : undefined,
            ["--tw-enter-translate-x" as string]: `${dir * 16}px`,
          }}
        >
          <span className={cn("max-w-full truncate", current ? "text-neutral-900 dark:text-white" : "text-neutral-400 dark:text-neutral-500")}>
            {current?.label ?? placeholder}
          </span>
        </span>
      </div>
      <button
        type="button"
        onClick={() => step(1)}
        aria-label={`Next ${placeholder.toLowerCase()}`}
        className="flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-neutral-400 active:bg-white/10 active:text-white"
      >
        <ChevronRight className="size-5" />
      </button>
    </div>
  )
}

/** Full-width segmented toggle (e.g. Expense / Income). */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: readonly { value: T; label: string }[]
  /** Null: nothing picked yet. */
  value: T | null
  onChange: (value: T) => void
}) {
  return (
    <div
      className="chip grid rounded-full p-1"
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          aria-pressed={value === o.value}
          className={cn(
            "h-10 min-w-0 cursor-pointer truncate rounded-full border transition-colors",
            // Five or more segments: smaller and tighter so "Breakfast" fits.
            options.length >= 5 ? "px-0 text-[13px] tracking-tight" : "px-1 text-sm",
            value === o.value
              ? "gloss font-medium"
              : "border-transparent text-neutral-500 dark:text-neutral-400"
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

/**
 * A small pill that steps through a few units each tap (lbs → kg → BW).
 * Takes far less room than a row of chips for something set once.
 */
export function UnitToggle<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: readonly { value: T; label: string }[]
  value: T
  onChange: (value: T) => void
  label: string
}) {
  const i = options.findIndex((o) => o.value === value)
  const current = options[i] ?? options[0]
  return (
    <button
      type="button"
      onClick={() => onChange(options[(i + 1) % options.length].value)}
      aria-label={`${label}: ${current.label}. Tap to change.`}
      className="chip h-10 min-w-14 cursor-pointer rounded-full border px-3 text-sm font-medium text-neutral-700 dark:text-neutral-200"
    >
      {current.label}
    </button>
  )
}

/** Recent entries, folded into one "Recent" box that opens as a list. */
export function Recents({
  items,
  onPick,
  label = "Recent",
}: {
  items: { key: string; label: string }[]
  onPick: (key: string) => void
  /** What the closed box says: "Recent meals", "Recent lifts". */
  label?: string
}) {
  if (!items.length) return null
  return (
    <MenuBox
      label={label}
      muted
      icon={<History className="size-4 shrink-0 text-neutral-400" />}
      ariaLabel={label}
      rows={items.map((i) => ({ key: i.key, label: i.label, onPick: () => onPick(i.key) }))}
    />
  )
}

/**
 * The date, shrunk to a pill that reads "Today" (or "Yesterday", or the
 * date). The real date picker sits invisibly on top, so a tap opens it.
 */
export function DatePill({
  value,
  onChange,
  today,
  className,
}: {
  value: string
  onChange: (v: string) => void
  today: string
  className?: string
}) {
  const yesterday = React.useMemo(() => {
    const d = new Date(`${today}T12:00:00`)
    d.setDate(d.getDate() - 1)
    // Built from local parts; toISOString would shift it into UTC.
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
  }, [today])
  const text =
    value === today
      ? "Today"
      : value === yesterday
        ? "Yesterday"
        : new Date(`${value}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" })
  return (
    <label className={cn("chip relative flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-sm text-neutral-700 dark:text-neutral-300", className)}>
      <CalendarDays className="size-4 text-neutral-400" />
      {text}
      <input
        type="date"
        value={value}
        max={today}
        onChange={(e) => e.target.value && onChange(e.target.value)}
        aria-label="Date"
        className="absolute inset-0 cursor-pointer opacity-0"
      />
    </label>
  )
}

/** Optional fields, folded away until asked for. */
export function More({
  label = "More",
  defaultOpen = false,
  children,
}: {
  label?: string
  defaultOpen?: boolean
  children: React.ReactNode
}) {
  const [open, setOpen] = React.useState(defaultOpen)
  return (
    <div className="flex flex-col gap-3">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex cursor-pointer items-center gap-1 self-start px-1 text-sm text-neutral-500 dark:text-neutral-400"
      >
        {label}
        <ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} />
      </button>
      {open && children}
    </div>
  )
}

/** The finish button: the same glossy green as the + menu. */
export function SaveButton({
  busy,
  disabled,
  children = "Save",
  className,
}: {
  busy: boolean
  disabled?: boolean
  children?: React.ReactNode
  className?: string
}) {
  return (
    <button
      type="submit"
      disabled={busy || disabled}
      className={cn(
        "gloss-green mt-2 h-14 w-full cursor-pointer rounded-full text-base font-medium transition-transform active:scale-[0.98] disabled:cursor-default disabled:opacity-40",
        className
      )}
    >
      {busy ? "Saving…" : children}
    </button>
  )
}

export function ErrorText({ children }: { children: React.ReactNode }) {
  if (!children) return null
  return (
    <p role="alert" className="rounded-2xl bg-red-50 px-4 py-2.5 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-300">
      {children}
    </p>
  )
}

/** "12.5" → 12.5, "" or junk → null. */
export function toNumber(value: string): number | null {
  const n = Number(value.replace(/,/g, "").trim())
  return value.trim() === "" || !Number.isFinite(n) ? null : n
}

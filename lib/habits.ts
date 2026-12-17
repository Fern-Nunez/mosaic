// Daily habits ("dopamine dots") — the tappable icons in the top bar.
// Each tap records a habit_completions row in Supabase, scoped per
// dashboard (workspace).

import {
  Activity,
  AlarmClock,
  Apple,
  Bath,
  Bed,
  Bell,
  Bike,
  Book,
  BookOpen,
  Brain,
  Briefcase,
  Camera,
  Carrot,
  ChefHat,
  Clock,
  Code,
  Coffee,
  Cookie,
  Croissant,
  CupSoda,
  Dog,
  Droplet,
  Dumbbell,
  Feather,
  Flame,
  Flower2,
  Footprints,
  Gamepad2,
  GraduationCap,
  Guitar,
  Headphones,
  Heart,
  HeartHandshake,
  House,
  Leaf,
  Lightbulb,
  ListTodo,
  MapPin,
  Medal,
  Moon,
  Mountain,
  Music,
  Notebook,
  Paintbrush,
  Palette,
  PenLine,
  PiggyBank,
  Pill,
  Rocket,
  Salad,
  ShowerHead,
  Smile,
  Sparkles,
  Sprout,
  Star,
  Stethoscope,
  Sun,
  Target,
  Timer,
  TreePine,
  Trophy,
  Utensils,
  Waves,
  Wind,
  Wine,
  Zap,
  type LucideIcon,
} from "lucide-react"

export type Habit = {
  id: string
  name: string
  /** Key into HABIT_ICONS; falls back to the first icon if unknown. */
  icon: string
  /**
   * Weekdays it's due, 0 = Sunday … 6 = Saturday. Null/empty = every day.
   * (Needs the habits.days column; older rows have none.)
   */
  days?: number[] | null
  /** When it was added (ISO time). */
  createdAt?: string | null
}

export const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]

/** Is this habit scheduled on the given "YYYY-MM-DD" day? */
export function isDueOn(habit: Habit, day: string): boolean {
  if (!habit.days || habit.days.length === 0 || habit.days.length === 7) return true
  const [y, m, d] = day.split("-").map(Number)
  return habit.days.includes(new Date(y, m - 1, d, 12).getDay())
}

/** "Every day", "Weekdays", "Mon, Wed, Fri"… */
export function scheduleLabel(days: number[] | null | undefined): string {
  if (!days || days.length === 0 || days.length === 7) return "Every day"
  const sorted = [...days].sort()
  if (sorted.join() === "1,2,3,4,5") return "Weekdays"
  if (sorted.join() === "0,6") return "Weekends"
  if (sorted.length === 1) return `Every ${["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][sorted[0]]}`
  return sorted.map((d) => WEEKDAY_SHORT[d]).join(", ")
}

// A curated set to pick from when adding a habit. Keys are stored, so
// don't rename an existing one — add new entries to the end instead.
export const HABIT_ICONS: { key: string; icon: LucideIcon }[] = [
  { key: "droplet", icon: Droplet },
  { key: "cupsoda", icon: CupSoda },
  { key: "coffee", icon: Coffee },
  { key: "wine", icon: Wine },
  { key: "dumbbell", icon: Dumbbell },
  { key: "bike", icon: Bike },
  { key: "footprints", icon: Footprints },
  { key: "activity", icon: Activity },
  { key: "mountain", icon: Mountain },
  { key: "waves", icon: Waves },
  { key: "book", icon: BookOpen },
  { key: "book-closed", icon: Book },
  { key: "notebook", icon: Notebook },
  { key: "pen", icon: PenLine },
  { key: "graduation", icon: GraduationCap },
  { key: "lightbulb", icon: Lightbulb },
  { key: "code", icon: Code },
  { key: "briefcase", icon: Briefcase },
  { key: "listtodo", icon: ListTodo },
  { key: "apple", icon: Apple },
  { key: "carrot", icon: Carrot },
  { key: "salad", icon: Salad },
  { key: "chefhat", icon: ChefHat },
  { key: "utensils", icon: Utensils },
  { key: "croissant", icon: Croissant },
  { key: "cookie", icon: Cookie },
  { key: "moon", icon: Moon },
  { key: "bed", icon: Bed },
  { key: "sun", icon: Sun },
  { key: "alarm", icon: AlarmClock },
  { key: "clock", icon: Clock },
  { key: "timer", icon: Timer },
  { key: "bell", icon: Bell },
  { key: "brain", icon: Brain },
  { key: "heart", icon: Heart },
  { key: "handshake-heart", icon: HeartHandshake },
  { key: "smile", icon: Smile },
  { key: "pill", icon: Pill },
  { key: "stethoscope", icon: Stethoscope },
  { key: "bath", icon: Bath },
  { key: "shower", icon: ShowerHead },
  { key: "leaf", icon: Leaf },
  { key: "sprout", icon: Sprout },
  { key: "flower", icon: Flower2 },
  { key: "tree", icon: TreePine },
  { key: "flame", icon: Flame },
  { key: "wind", icon: Wind },
  { key: "music", icon: Music },
  { key: "headphones", icon: Headphones },
  { key: "guitar", icon: Guitar },
  { key: "paintbrush", icon: Paintbrush },
  { key: "palette", icon: Palette },
  { key: "camera", icon: Camera },
  { key: "feather", icon: Feather },
  { key: "gamepad", icon: Gamepad2 },
  { key: "dog", icon: Dog },
  { key: "house", icon: House },
  { key: "mappin", icon: MapPin },
  { key: "piggybank", icon: PiggyBank },
  { key: "target", icon: Target },
  { key: "medal", icon: Medal },
  { key: "trophy", icon: Trophy },
  { key: "star", icon: Star },
  { key: "rocket", icon: Rocket },
  { key: "sparkles", icon: Sparkles },
  { key: "zap", icon: Zap },
]

export function habitIcon(key: string): LucideIcon {
  return HABIT_ICONS.find((entry) => entry.key === key)?.icon ?? HABIT_ICONS[0].icon
}

/** One habit completed on one day (mirrors the habit_completions row). */
export type Completion = { habitId: string; date: string }

export function dateKey(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, "0")
  const d = String(date.getDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

/** Habit ids completed on a given day. */
export function completedOn(
  completions: Completion[],
  day: string
): Set<string> {
  return new Set(
    completions.filter((c) => c.date === day).map((c) => c.habitId)
  )
}


/**
 * How many days in a row every habit due that day was done, counting back
 * from today. Today only counts once it's all done (until then the streak
 * runs through yesterday, so it doesn't look broken all morning). Days
 * with nothing due are skipped. A habit counts only from the first day it
 * was ever checked off, so adding a new one doesn't erase older days.
 */
export function allDoneStreak(habits: Habit[], completions: Completion[], today: string): number {
  if (habits.length === 0) return 0
  const doneOn = new Map<string, Set<string>>()
  const firstDone = new Map<string, string>()
  for (const c of completions) {
    if (!doneOn.has(c.date)) doneOn.set(c.date, new Set())
    doneOn.get(c.date)!.add(c.habitId)
    const first = firstDone.get(c.habitId)
    if (!first || c.date < first) firstDone.set(c.habitId, c.date)
  }
  const [y, m, d] = today.split("-").map(Number)
  let streak = 0
  for (let back = 0; back < 1000; back++) {
    const day = dateKey(new Date(y, m - 1, d - back))
    const due = habits.filter((h) => isDueOn(h, day) && (back === 0 || (firstDone.get(h.id) ?? "9999") <= day))
    if (due.length === 0) {
      if (back > 0 && [...firstDone.values()].every((f) => f > day)) break // before any habit existed
      continue
    }
    const done = doneOn.get(day)
    if (due.every((h) => done?.has(h.id))) streak++
    else if (back > 0) break
  }
  return streak
}

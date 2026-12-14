// Slot-based training programs. A program is a rotation of slots done in
// order whenever you can train; a missed day doesn't skip a slot, the next
// workout just picks up where you left off. Which slots were done lives in
// the workout_slot_logs table; the "what's next" math is in lib/app/slots.ts.

export type SlotExercise = {
  name: string
  sets: number
  /** Target as written in the program: "6-12", "20", "20-40". */
  target: string
  /** Timed hold: the reps box means seconds. */
  hold?: boolean
  /** "each leg" and similar. */
  per?: string
  note?: string
}

export type SlotCardio = {
  activity: "run" | "bike"
  /** "3-4 miles easy". */
  target: string
}

export type Slot = {
  /** 1-based position in the rotation. */
  n: number
  name: string
  focus: string
  minutes: string
  kind: "lift" | "cardio" | "rest"
  exercises: SlotExercise[]
  cardio?: SlotCardio
  /** Skill and stretch work, checked off rather than logged with numbers. */
  checklist?: string[]
}

export type Program = {
  id: string
  name: string
  slots: Slot[]
  /** Every Nth rotation is a deload: half the sets, same weights. */
  deloadEvery?: number
}

export const HYBRID: Program = {
  id: "hybrid",
  name: "Hybrid Training",
  deloadEvery: 6,
  slots: [
    {
      n: 1,
      name: "Upper A",
      focus: "Calisthenics-led strength",
      minutes: "80 min",
      kind: "lift",
      exercises: [
        { name: "Wall handstand hold", sets: 4, target: "20-40", hold: true, note: "Chest to wall. Skill, so it goes first." },
        { name: "Pull-ups", sets: 4, target: "6-12", note: "Past 12 clean: 20 lb DB between feet or backpack." },
        { name: "Barbell bench press", sets: 4, target: "5-8" },
        { name: "Dips", sets: 3, target: "8-15", note: "Past 15: 4s lowering, then backpack load." },
        { name: "Barbell bent-over row", sets: 3, target: "8-10" },
        { name: "Tuck front lever hold", sets: 4, target: "10-15", hold: true, note: "Advanced tuck once you own 15s." },
        { name: "DB lateral raise", sets: 3, target: "15-20" },
        { name: "Dead hang", sets: 2, target: "30-60", hold: true, note: "Tendon and grip work." },
      ],
    },
    {
      n: 2,
      name: "Lower A",
      focus: "Squat focus",
      minutes: "75 min",
      kind: "lift",
      exercises: [
        { name: "Back squat", sets: 4, target: "5-8", note: "Main lift." },
        { name: "Romanian deadlift", sets: 3, target: "8-10", note: "3-second lowering." },
        { name: "Hack squat", sets: 3, target: "10-12" },
        { name: "Bulgarian split squat", sets: 3, target: "10-12", per: "each leg", note: "Pause at the bottom when 12 is easy." },
        { name: "Standing calf raise", sets: 4, target: "12-15", note: "2s pause in the bottom stretch." },
        { name: "Tibialis raise", sets: 2, target: "20" },
        { name: "Wall sit", sets: 3, target: "45", hold: true },
        { name: "Hanging knee/leg raise", sets: 3, target: "10-15" },
      ],
    },
    {
      n: 3,
      name: "Easy run + skill",
      focus: "Aerobic base",
      minutes: "60-70 min",
      kind: "cardio",
      cardio: { activity: "run", target: "3-4 miles easy, conversational pace" },
      exercises: [{ name: "L-sit on dip bars", sets: 4, target: "max", hold: true }],
      checklist: ["Handstand kick-ups, 5 min", "Scap pull-ups 2 x 10", "Long stretch, 20 min"],
    },
    {
      n: 4,
      name: "Upper B",
      focus: "Weights-led hypertrophy",
      minutes: "80 min",
      kind: "lift",
      exercises: [
        { name: "Standing overhead press", sets: 4, target: "6-10" },
        { name: "Lat pulldown", sets: 4, target: "10-12" },
        { name: "Incline barbell press", sets: 3, target: "8-12" },
        { name: "Low cable row", sets: 3, target: "10-12", note: "Squeeze 1s at the chest." },
        { name: "Archer or deficit push-ups", sets: 3, target: "6-12" },
        { name: "Slow chin-up negatives", sets: 3, target: "3-5", note: "5 seconds down." },
        { name: "Barbell curl", sets: 3, target: "8-12" },
        { name: "Overhead cable triceps extension", sets: 3, target: "10-15" },
      ],
    },
    {
      n: 5,
      name: "Lower B",
      focus: "Hinge focus",
      minutes: "75 min",
      kind: "lift",
      exercises: [
        { name: "Conventional deadlift", sets: 3, target: "4-6", note: "Main lift." },
        { name: "Leg press", sets: 4, target: "10-15", note: "Feet mid-platform, deep." },
        { name: "Pistol squat to box", sets: 3, target: "5-8", per: "each leg", note: "Lower the box as you get stronger." },
        { name: "Nordic curl negatives", sets: 3, target: "3-5", note: "Lower as slow as you can." },
        { name: "Walking lunges", sets: 2, target: "12", per: "each leg" },
        { name: "Seated calf raise", sets: 3, target: "15-20" },
        { name: "L-sit or tuck L-sit", sets: 4, target: "10-20", hold: true },
      ],
    },
    {
      n: 6,
      name: "Bike + skill",
      focus: "Aerobic base",
      minutes: "75-90 min",
      kind: "cardio",
      cardio: { activity: "bike", target: "45-60 min moderate, short sentences" },
      exercises: [
        { name: "Wall handstand hold", sets: 3, target: "20-40", hold: true },
        { name: "Tuck front lever hold", sets: 3, target: "10-15", hold: true },
        { name: "Hollow body hold", sets: 3, target: "30", hold: true },
      ],
      checklist: ["Long stretch, 20 min"],
    },
    { n: 7, name: "Rest", focus: "Recovery", minutes: "", kind: "rest", exercises: [] },
  ],
}

export const PROGRAMS: Record<string, Program> = { [HYBRID.id]: HYBRID }

export function getProgram(id: string | null | undefined): Program | null {
  return (id && PROGRAMS[id]) || null
}

/** "Slot 5 · Lower B", saved in gym_weight.workout_class. */
export function slotLabel(slot: Slot) {
  return `Slot ${slot.n} · ${slot.name}`
}

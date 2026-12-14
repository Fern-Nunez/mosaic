// "Which slot is next" for a slot-based program (lib/app/program.ts).
// Pure functions over workout_slot_logs rows, so the logger, Today and
// reminders all agree.

import type { Program, Slot } from "@/lib/app/program"

export type SlotLog = {
  date: string
  slot: number
  status: "done" | "skipped"
  created_at: string
}

/** Newest first: by date, then by when it was saved. */
export function sortLogs(logs: SlotLog[]): SlotLog[] {
  return [...logs].sort((a, b) => (a.date === b.date ? b.created_at.localeCompare(a.created_at) : b.date.localeCompare(a.date)))
}

/**
 * The slot after the most recent one done or skipped, wrapping to slot 1.
 * Days with nothing logged don't move it: miss slot 5 today and it's still
 * slot 5 tomorrow.
 */
export function nextSlot(program: Program, logs: SlotLog[]): Slot {
  const last = sortLogs(logs)[0]
  if (!last) return program.slots[0]
  const i = program.slots.findIndex((s) => s.n === last.slot)
  return program.slots[(i + 1) % program.slots.length]
}

/** The slot finished today, if one was. */
export function doneToday(program: Program, logs: SlotLog[], today: string): Slot | null {
  const log = sortLogs(logs).find((l) => l.date === today && l.status === "done")
  return log ? (program.slots.find((s) => s.n === log.slot) ?? null) : null
}

/**
 * Which rotation the next slot belongs to (1-based). Every pass through the
 * last slot starts a new one.
 */
export function rotationNumber(program: Program, logs: SlotLog[]): number {
  const last = program.slots[program.slots.length - 1].n
  return logs.filter((l) => l.slot === last).length + 1
}

/** True when the coming rotation is a deload (half the sets, same weights). */
export function isDeload(program: Program, logs: SlotLog[]): boolean {
  return !!program.deloadEvery && rotationNumber(program, logs) % program.deloadEvery === 0
}

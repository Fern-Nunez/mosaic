"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { ListOrdered } from "lucide-react"

import { usePrefs } from "@/components/app/prefs-context"
import { Switch } from "@/components/ui/switch"
import { HYBRID } from "@/lib/app/program"
import { savePrefs } from "@/lib/app/save-prefs"

/**
 * More → Training program. On, the workout logger opens on the next slot
 * of the rotation instead of a blank form, and Today shows what's up next.
 */
export function TrainingProgramSetting() {
  const router = useRouter()
  const { prefs, userId } = usePrefs()
  const [on, setOn] = React.useState(prefs.trainingProgram === HYBRID.id)
  const [error, setError] = React.useState<string | null>(null)

  async function toggle(v: boolean) {
    setOn(v)
    setError(null)
    const err = await savePrefs(userId, { trainingProgram: v ? HYBRID.id : null })
    if (err) {
      setOn(!v)
      return setError(err)
    }
    router.refresh()
  }

  return (
    <div className="flex flex-col px-4 py-1.5">
      <div className="flex min-h-11 items-center gap-3 text-[15px] text-neutral-900 dark:text-neutral-100">
        <ListOrdered className="size-5 shrink-0 text-neutral-500 dark:text-neutral-400" />
        <span className="flex-1">{HYBRID.name} program</span>
        <Switch checked={on} onCheckedChange={toggle} className="data-checked:bg-[#318E63]" />
      </div>
      <p className="pb-1.5 pl-8 text-xs text-neutral-500 dark:text-neutral-400">
        {HYBRID.slots.length}-slot rotation. + → Workout opens the next slot; missed days don&apos;t skip one.
      </p>
      {error && <p className="pb-1.5 pl-8 text-sm text-red-600 dark:text-red-400">{error}</p>}
    </div>
  )
}

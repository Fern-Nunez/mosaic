import { cookies } from "next/headers"
import { NextResponse } from "next/server"

import { FIRST_MOSAIC_MONTH } from "@/lib/app/mosaic"
import { currentMonths, loadMosaicLogs, mosaicArt } from "@/lib/app/mosaic-data"
import { createClient } from "@/lib/supabase/server"

/** Finished months and their pictures, for the shelf. Never sends one that's still to come. */
export async function GET(request: Request) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 })

  // The last finished month by the phone's clock.
  const last = new URL(request.url).searchParams.get("last") ?? ""
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(last) || last >= currentMonths().to) {
    return NextResponse.json({ error: "Not a month." }, { status: 400 })
  }
  if (last < FIRST_MOSAIC_MONTH) return NextResponse.json({ art: {}, logs: null })

  const workspace = (await cookies()).get("mosaic-workspace")?.value ?? "personal"
  const logs = await loadMosaicLogs(supabase, user.id, workspace, FIRST_MOSAIC_MONTH, last)
  return NextResponse.json({ art: mosaicArt(FIRST_MOSAIC_MONTH, last), logs })
}

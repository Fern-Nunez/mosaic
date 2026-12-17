"use client"

import * as React from "react"
import { Dialog } from "@base-ui/react/dialog"
import { Play, X } from "lucide-react"

import { Medal } from "@/components/app/medal"
import { MosaicPicture } from "@/components/app/mosaic-picture"
import { usePrefs } from "@/components/app/prefs-context"
import { useToday } from "@/components/app/use-today"
import { CATEGORY_META } from "@/components/app/trends/meta"
import { useHabits } from "@/components/dashboard/habits-context"
import { useWorkspace } from "@/components/dashboard/workspace-context"
import { keyToDate } from "@/lib/app/dates"
import { artColors, MEDALS, MOSAIC_H, MOSAIC_SECTIONS, MOSAIC_W, monthName, type MosaicLogs } from "@/lib/app/mosaic"
import { anyLogged, periodLabel, readRecap, recapPeriod, recapTiles, type Recap, type RecapData, type RecapKind } from "@/lib/app/recap"
import { cn } from "@/lib/utils"

/** "Your week" on Sunday to Tuesday, "Your month" on the 1st to the 3rd. */
const isFresh = (kind: RecapKind, today: string) => (kind === "week" ? keyToDate(today).getDay() <= 2 : Number(today.slice(8)) <= 3)

/** The cards that open the recaps. On Today they're only there while they're new. */
export function RecapCards({ today, logs, workspace, freshOnly = false }: { today: string; logs: MosaicLogs; workspace: string; freshOnly?: boolean }) {
  const { active } = useWorkspace()
  const { loaded } = useHabits()
  // Right after switching dashboards the logs are still the old one's.
  if (!loaded || workspace !== active.id) return null
  return (["month", "week"] as const)
    .filter((kind) => !freshOnly || isFresh(kind, today))
    .map((kind) => <RecapCard key={`${active.id}:${kind}:${today}`} kind={kind} today={today} logs={logs} />)
}

function RecapCard({ kind, today, logs }: { kind: RecapKind; today: string; logs: MosaicLogs }) {
  const { prefs } = usePrefs()
  const { habits, completions } = useHabits()
  const [open, setOpen] = React.useState(false)
  const period = recapPeriod(kind, today)
  if (!anyLogged({ logs, completions }, period)) return null
  const tiles = recapTiles(kind, { logs, habits, completions, prefs, today })

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="glass flex w-full cursor-pointer items-center gap-4 rounded-2xl p-4 text-left transition-transform active:scale-[0.985]"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] text-neutral-900 dark:text-neutral-100">Your {kind}</span>
          <span className="block text-xs text-neutral-500 dark:text-neutral-400">{periodLabel(kind, period)}</span>
        </span>
        <Tiles tiles={tiles} className={kind === "week" ? "w-16 gap-[3px]" : "w-36 gap-px"} tile={kind === "week" ? "rounded-[2px]" : "rounded-[1px]"} />
      </button>
      <RecapStory open={open} onClose={() => setOpen(false)} kind={kind} today={today} />
    </>
  )
}

/** A column per day and a row per section, lit in its color when it was logged. */
function Tiles({ tiles, className, tile }: { tiles: Recap["tiles"]; className?: string; tile?: string }) {
  return (
    <span aria-hidden className={cn("grid shrink-0", className)} style={{ gridTemplateColumns: `repeat(${tiles[0]?.days.length ?? 1}, minmax(0, 1fr))` }}>
      {tiles.flatMap((t) =>
        t.days.map((v, i) => (
          <span key={`${t.id}${i}`} className={cn("aspect-square bg-white/[0.08]", tile)}>
            {!!v && (
              // Part of a day's habits or supplements is a dimmer tile.
              <span className={cn("block size-full", tile)} style={{ backgroundColor: CATEGORY_META[t.id].color, opacity: v < 1 ? 0.5 : 1 }} />
            )}
          </span>
        ))
      )}
    </span>
  )
}

/** For testing: open either recap any day, whatever was logged. */
export function RecapTestRows({ rowClassName }: { rowClassName: string }) {
  const today = useToday()
  const [open, setOpen] = React.useState<RecapKind | null>(null)
  const [shown, setShown] = React.useState<RecapKind>("week")
  if (!today) return null
  return (
    <>
      {(["week", "month"] as const).map((kind) => (
        <button
          key={kind}
          type="button"
          onClick={() => {
            setShown(kind)
            setOpen(kind)
          }}
          className={cn(rowClassName, "cursor-pointer")}
        >
          <Play className="size-5 text-neutral-500 dark:text-neutral-400" />
          <span className="flex-1">{kind === "week" ? "Weekly" : "Monthly"} recap</span>
          <span className="text-sm text-neutral-500 dark:text-neutral-400">{periodLabel(kind, recapPeriod(kind, today))}</span>
        </button>
      ))}
      <RecapStory key={shown} open={open !== null} onClose={() => setOpen(null)} kind={shown} today={today} />
    </>
  )
}

/* ----------------------------------------------------------------- Story */

export function RecapStory({ open, onClose, kind, today }: { open: boolean; onClose: () => void; kind: RecapKind; today: string }) {
  const popup = React.useRef<HTMLDivElement>(null)
  const { prefs } = usePrefs()
  const { habits, completions } = useHabits()
  const [data, setData] = React.useState<RecapData | null>(null)
  const [failed, setFailed] = React.useState(false)
  const [at, setAt] = React.useState(0)

  const wants = open && !data && !failed
  React.useEffect(() => {
    if (!wants) return
    let cancelled = false
    fetch(`/api/recap?kind=${kind}&today=${today}`)
      .then((res) => (res.ok ? res.json() : Promise.reject()))
      .then(
        (d: RecapData) => !cancelled && setData(d),
        () => !cancelled && setFailed(true)
      )
    return () => {
      cancelled = true
    }
  }, [wants, kind, today])

  const recap = React.useMemo(
    () => (data ? readRecap(kind, data, { habits, completions, prefs, today }) : null),
    [data, kind, habits, completions, prefs, today]
  )
  const slides = React.useMemo(() => (recap ? slidesOf(recap) : []), [recap])
  const index = Math.min(at, slides.length - 1)
  const slide = slides[index]
  const go = (by: number) => {
    if (!slides.length) return
    if (at + by >= slides.length) onClose()
    else setAt(Math.max(0, index + by))
  }

  // Plays like a slideshow: the current line fills up, then it moves on.
  // The last screen stays, so there's time to share.
  const fill = React.useRef<HTMLSpanElement>(null)
  const last = index === slides.length - 1
  const id = slide?.id
  React.useEffect(() => {
    const el = fill.current
    if (!open || !id || !el) return
    const run = el.animate([{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], {
      duration: SLIDE_MS[id] ?? 6000,
      easing: "linear",
      fill: "forwards",
    })
    if (!last) run.onfinish = () => setAt(index + 1)
    return () => run.cancel()
  }, [open, id, index, last])

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => !next && onClose()}
      onOpenChangeComplete={(next) => {
        if (next) return
        // Fresh numbers, and from the start, the next time.
        setAt(0)
        setData(null)
        setFailed(false)
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 touch-none bg-[#0B0B0C] transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <Dialog.Popup
          ref={popup}
          initialFocus={popup}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight") go(1)
            if (e.key === "ArrowLeft") go(-1)
          }}
          // touch-none: a swipe here never scrolls the page behind it.
          className="fixed inset-0 z-50 mx-auto flex w-full max-w-[440px] touch-none flex-col overscroll-none px-6 text-white outline-none transition-all duration-200 ease-out select-none data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0"
          style={{
            paddingTop: "max(16px, calc(env(safe-area-inset-top) + 8px))",
            paddingBottom: "max(24px, env(safe-area-inset-bottom))",
          }}
        >
          <div aria-hidden className="flex h-[3px] shrink-0 gap-1">
            {slides.map((s, i) => (
              <span key={s.id} className="relative flex-1 overflow-hidden rounded-full bg-white/20">
                {i < index && <span className="absolute inset-0 bg-white" />}
                {i === index && <span ref={fill} className="absolute inset-0 origin-left bg-white" style={{ transform: "scaleX(0)" }} />}
              </span>
            ))}
          </div>
          <div className="flex shrink-0 items-center justify-between pt-3">
            <Dialog.Title className="text-sm text-white/65">
              Your {kind} · {periodLabel(kind, recapPeriod(kind, today))}
            </Dialog.Title>
            <Dialog.Close
              aria-label="Close"
              className="relative z-20 -mr-3 flex size-11 cursor-pointer items-center justify-center rounded-full outline-none active:bg-white/15 focus-visible:bg-white/15"
            >
              <X className="size-5" strokeWidth={1.75} />
            </Dialog.Close>
          </div>

          {/* Left half goes back, right half goes on. Buttons sit above these. */}
          <button type="button" aria-label="Back" onClick={() => go(-1)} className="absolute inset-y-0 left-0 z-10 w-1/2 cursor-pointer outline-none" />
          <button type="button" aria-label="Next" onClick={() => go(1)} className="absolute inset-y-0 right-0 z-10 w-1/2 cursor-pointer outline-none" />

          <div aria-live="polite" className="flex min-h-0 flex-1 flex-col justify-center pb-11">
            {slide ? (
              <div key={slide.id} className="flex flex-col animate-in fade-in-0 slide-in-from-bottom-3 duration-500 motion-reduce:animate-none">
                {slide.body}
              </div>
            ) : failed ? (
              <div className="relative z-20 flex flex-col items-center gap-4 text-center">
                <p className="text-[15px] text-white/65">Couldn&apos;t load your {kind}.</p>
                <button type="button" onClick={() => setFailed(false)} className={pill}>
                  Try again
                </button>
              </div>
            ) : (
              <div aria-busy="true" aria-label="Loading" className="mx-auto aspect-square w-full animate-pulse rounded-2xl bg-white/[0.06]" />
            )}
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

/** How long each screen stays up. Longer where there's more to read. */
const SLIDE_MS: Record<string, number> = { days: 5000, notes: 6000, numbers: 8000, money: 5000, medals: 6000, picture: 5000 }

const pill = "flex h-12 cursor-pointer items-center justify-center rounded-full bg-white px-7 text-[15px] font-medium text-black outline-none transition-transform active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-white/50"

const Heading = ({ children }: { children: React.ReactNode }) => <h2 className="text-[32px] leading-tight font-medium tracking-tight text-balance">{children}</h2>

const Dot = ({ color }: { color: string }) => <span className="size-2.5 shrink-0 rounded-[3px]" style={{ backgroundColor: color }} />

/** "Thursday", or "Thu, Dec 17" in a month. */
const dayName = (key: string, kind: RecapKind) =>
  kind === "week"
    ? keyToDate(key).toLocaleDateString("en-US", { weekday: "long" })
    : keyToDate(key).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })

/** Only the screens there's something to say on. */
function slidesOf(r: Recap): { id: string; body: React.ReactNode }[] {
  const slides: { id: string; body: React.ReactNode }[] = []
  const total = r.days.length
  const active = r.days.filter((_, i) => r.tiles.some((t) => t.days[i])).length

  slides.push({
    id: "days",
    body: (
      <>
        <Heading>
          You showed up {active} of {total} days
        </Heading>
        {r.kind === "week" ? (
          <div className="flex flex-col gap-2 pt-9">
            <Tiles tiles={r.tiles} className="w-full gap-1.5" tile="rounded-md" />
            <div aria-hidden className="grid grid-cols-7 gap-1.5 text-center text-xs text-white/50">
              {r.days.map((d) => (
                <span key={d}>{keyToDate(d).toLocaleDateString("en-US", { weekday: "narrow" })}</span>
              ))}
            </div>
          </div>
        ) : (
          <Tiles tiles={r.tiles} className="mt-9 w-full gap-0.5" tile="rounded-[2px]" />
        )}
        <ul className="flex flex-wrap gap-x-4 gap-y-2 pt-7 text-[13px] text-white/65">
          {r.tiles.map((t) => (
            <li key={t.id} className="flex items-center gap-1.5">
              <Dot color={CATEGORY_META[t.id].color} />
              {CATEGORY_META[t.id].label}
            </li>
          ))}
        </ul>
      </>
    ),
  })

  const notes = [
    r.best && { label: "Best day", value: dayName(r.best.day, r.kind), sub: `${r.best.done} of ${r.best.total} sections`, color: null },
    r.steady && { label: "Going strong", value: CATEGORY_META[r.steady.id].title, sub: r.steady.label, color: CATEGORY_META[r.steady.id].color },
    r.work && { label: "Room to grow", value: CATEGORY_META[r.work.id].title, sub: r.work.label, color: CATEGORY_META[r.work.id].color },
  ].filter((n) => !!n)
  if (notes.length) {
    slides.push({
      id: "notes",
      body: (
        <dl className="flex flex-col gap-10">
          {notes.map((n) => (
            <div key={n.label}>
              <dt className="text-sm text-white/65">{n.label}</dt>
              <dd className="pt-1 text-[32px] leading-tight font-medium tracking-tight" style={{ color: n.color ?? undefined }}>
                {n.value}
              </dd>
              <dd className="pt-1 text-sm text-white/65 tabular-nums">{n.sub}</dd>
            </div>
          ))}
        </dl>
      ),
    })
  }

  if (r.numbers.length) {
    slides.push({
      id: "numbers",
      body: (
        <>
          <Heading>Your numbers</Heading>
          <ul className="flex flex-col pt-6">
            {r.numbers.map((n) => (
              <li key={n.id} className="flex min-h-[62px] items-center gap-3.5 border-t border-white/10 first:border-t-0">
                <Dot color={CATEGORY_META[n.id].color} />
                <span className="min-w-0 flex-1">
                  <span className="block text-xl font-medium tracking-tight tabular-nums">{n.value}</span>
                  <span className="block text-[13px] text-white/65">{n.label}</span>
                </span>
                {n.change && <span className="text-sm text-white/65 tabular-nums">{n.change}</span>}
              </li>
            ))}
          </ul>
          {r.numbers.some((n) => n.change) && <p className="pt-3 text-right text-xs text-white/50">vs. the {r.kind} before</p>}
        </>
      ),
    })
  }

  if (r.money) {
    slides.push({
      id: "money",
      body: (
        <>
          <p className="text-sm text-white/65">You spent</p>
          <p className="pt-1 text-[56px] leading-none font-medium tracking-tight tabular-nums">{r.money.spent}</p>
          {r.money.change && <p className="pt-3 text-[15px] text-white/65">{r.money.change}</p>}
          {r.money.top && (
            <div className="pt-12">
              <p className="text-sm text-white/65">Most of it on</p>
              <p className="pt-1 text-[32px] leading-tight font-medium tracking-tight">{r.money.top.name}</p>
              <p className="pt-1 text-sm text-white/65 tabular-nums">{r.money.top.amount}</p>
            </div>
          )}
        </>
      ),
    })
  }

  if (r.medals.length) {
    const won = r.medals.filter((m) => m.up).length
    slides.push({
      id: "medals",
      body: (
        <>
          <Heading>{won ? `${won} new medal${won === 1 ? "" : "s"}` : "Your medals"}</Heading>
          <ul className="flex flex-col pt-6">
            {r.medals.map((m) => (
              <li key={m.id} className="flex min-h-[62px] items-center gap-4 border-t border-white/10 first:border-t-0">
                <Medal tier={m.tier} section={m.id} size={44} className="shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px]">{CATEGORY_META[m.id].title}</span>
                  <span className="block text-[13px] text-white/65">{m.tier ? MEDALS[m.tier - 1].name : ""}</span>
                </span>
                {m.up && <span className="rounded-full bg-white/10 px-2.5 py-1 text-xs">New</span>}
              </li>
            ))}
          </ul>
        </>
      ),
    })
  }

  if (r.picture) slides.push({ id: "picture", body: <PictureSlide kind={r.kind} picture={r.picture} /> })
  return slides
}

/* ----------------------------------------------------------------- Share */

type Picture = NonNullable<Recap["picture"]>

function PictureSlide({ kind, picture }: { kind: RecapKind; picture: Picture }) {
  const name = monthName(picture.month)
  const [image, setImage] = React.useState<File | null>(null)

  // Made ahead of time: phones only open the share menu straight from a tap.
  React.useEffect(() => {
    let cancelled = false
    drawShare(picture).then((file) => !cancelled && setImage(file))
    return () => {
      cancelled = true
    }
  }, [picture])

  async function share() {
    if (!image) return
    if (navigator.canShare?.({ files: [image] })) {
      // Closing the share menu without picking anything isn't a problem.
      await navigator.share({ files: [image] }).catch(() => {})
      return
    }
    const url = URL.createObjectURL(image)
    const link = document.createElement("a")
    link.href = url
    link.download = image.name
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <>
      {/* Narrower on short phones, so the button always fits. */}
      <div className="mx-auto w-full" style={{ maxWidth: `calc((100svh - 330px) * ${MOSAIC_W} / ${MOSAIC_H})` }}>
        <MosaicPicture art={picture.art} on={picture.on} label={kind === "month" ? picture.art.name : `${name} so far`} />
      </div>
      <div className="flex items-baseline justify-between gap-4 pt-5">
        <div>
          <h2 className="text-2xl font-medium tracking-tight">{kind === "month" ? picture.art.name : `${name} so far`}</h2>
          <p className="text-sm text-white/65">
            {picture.sections.length} of {MOSAIC_SECTIONS.length} sections
          </p>
        </div>
        <p className="text-[32px] font-medium tracking-tight tabular-nums">{picture.percent}%</p>
      </div>
      <button type="button" onClick={share} className={cn(pill, "relative z-20 mt-7 w-full")}>
        Share
      </button>
    </>
  )
}

/** The picture, month, percent and which sections were on. No private numbers. */
async function drawShare({ month, art, on, percent, sections }: Picture): Promise<File | null> {
  const canvas = document.createElement("canvas")
  canvas.width = 1080
  canvas.height = 1350
  const ctx = canvas.getContext("2d")
  if (!ctx) return null
  const font = getComputedStyle(document.body).fontFamily
  await document.fonts.ready
  ctx.fillStyle = "#0B0B0C"
  ctx.fillRect(0, 0, canvas.width, canvas.height)

  const cell = 25
  const left = (canvas.width - cell * MOSAIC_W) / 2
  const right = canvas.width - left
  const square = (x: number, y: number, size: number, round: number) => {
    ctx.beginPath()
    ctx.roundRect(x, y, size, size, round)
    ctx.fill()
  }
  artColors(art).forEach((color, i) => {
    ctx.fillStyle = on[i] ? color : "#1C1C1E"
    square(left + (i % MOSAIC_W) * cell + 1, 72 + Math.floor(i / MOSAIC_W) * cell + 1, cell - 2, 5)
  })

  const text = (value: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign, weight = 400) => {
    ctx.font = `${weight} ${size}px ${font}`
    ctx.fillStyle = color
    ctx.textAlign = align
    ctx.fillText(value, x, y)
  }
  text(monthName(month), left, 1213, 56, "#FFFFFF", "left", 500)
  text(`${percent}%`, right, 1213, 56, "#FFFFFF", "right", 500)
  sections.forEach((id, i) => {
    ctx.fillStyle = CATEGORY_META[id].color
    square(left + i * 36, 1253, 24, 7)
  })
  text(`${sections.length} of ${MOSAIC_SECTIONS.length} sections`, left + sections.length * 36 + 8, 1275, 28, "#A3A3A3", "left")
  text("Mosaic", right, 1275, 28, "#A3A3A3", "right")

  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/png"))
  return blob && new File([blob], `mosaic-${month}.png`, { type: "image/png" })
}

"use client"

import * as React from "react"

import { artColors, MOSAIC_H, MOSAIC_W, type MosaicArt } from "@/lib/app/mosaic"
import { cn } from "@/lib/utils"

const POP_MS = 420

/** Grows a little past full size, then settles. */
const pop = (t: number) => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2

const readSeen = (key: string | undefined, count: number) => {
  try {
    const saved = key ? window.localStorage.getItem(key) : null
    return saved?.length === count ? Array.from(saved, (c) => c === "1") : null
  } catch {
    return null
  }
}

/**
 * The picture, with covered pixels left dark. Pixels uncovered since it was
 * last seen pop in once it's on screen.
 */
export function MosaicPicture({
  art,
  on,
  seenKey,
  label,
  className,
}: {
  art: MosaicArt
  /** Which pixels are uncovered. Null while that's still loading. */
  on: boolean[] | null
  /** Remembers what was already seen under this key. Without it, nothing pops in. */
  seenKey?: string
  label: string
  className?: string
}) {
  const canvas = React.useRef<HTMLCanvasElement>(null)
  // What's on the canvas right now.
  const shown = React.useRef<boolean[] | null>(null)
  const colors = React.useMemo(() => artColors(art), [art])

  React.useEffect(() => {
    const el = canvas.current
    const box = el?.parentElement
    const ctx = el?.getContext("2d")
    if (!el || !box || !ctx) return

    const none = new Array<boolean>(colors.length).fill(false)
    const before = shown.current ?? readSeen(seenKey, colors.length) ?? (seenKey ? none : on) ?? none
    const now = on ?? before
    const fresh = now.flatMap((v, i) => (v && !before[i] ? [i] : []))
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    // Random starts, spread out longer the more there are.
    const spread = Math.min(1400, fresh.length * 12)
    const starts = new Map(fresh.map((i) => [i, Math.random() * spread]))

    let width = 0
    // Each square starts and ends on a whole device pixel, so it's sharp and
    // still fills the width (some squares are one device pixel wider).
    const edge = (n: number) => Math.round((n * width) / MOSAIC_W)
    /** Draws it all. "at" is how long the new pixels have been popping in. */
    const draw = (at: number) => {
      ctx.clearRect(0, 0, el.width, el.height)
      const gap = Math.max(1, Math.round((width / MOSAIC_W) * 0.09))
      for (let i = 0; i < colors.length; i++) {
        const start = starts.get(i)
        const t = start === undefined ? 1 : Math.min(1, Math.max(0, (at - start) / POP_MS))
        const col = i % MOSAIC_W
        const row = Math.floor(i / MOSAIC_W)
        const x = edge(col)
        const y = edge(row)
        const w = edge(col + 1) - x - gap
        const h = edge(row + 1) - y - gap
        const round = w * 0.2
        if (!now[i] || t < 1) {
          ctx.fillStyle = "rgb(128 128 128 / 0.14)"
          ctx.beginPath()
          ctx.roundRect(x, y, w, h, round)
          ctx.fill()
        }
        if (now[i] && t > 0) {
          const size = Math.max(0, pop(t))
          ctx.fillStyle = colors[i]
          ctx.beginPath()
          ctx.roundRect(x + (w * (1 - size)) / 2, y + (h * (1 - size)) / 2, w * size, h * size, round)
          ctx.fill()
        }
      }
    }

    let frame = 0
    let at = still || !fresh.length ? Infinity : 0
    const fit = () => {
      const dpr = window.devicePixelRatio || 1
      const next = Math.round(box.clientWidth * dpr)
      if (!next || next === width) return
      width = next
      el.width = width
      el.height = edge(MOSAIC_H)
      el.style.width = `${el.width / dpr}px`
      el.style.height = `${el.height / dpr}px`
      draw(at)
    }
    const resize = new ResizeObserver(fit)
    resize.observe(box)
    fit()

    const finish = () => {
      at = Infinity
      shown.current = now
      try {
        if (seenKey) window.localStorage.setItem(seenKey, now.map((v) => (v ? "1" : "0")).join(""))
      } catch {
        // Private mode: they just pop in again next time.
      }
    }
    if (!on) return () => resize.disconnect()

    const play = () => {
      const began = performance.now()
      const step = () => {
        at = performance.now() - began
        if (at >= spread + POP_MS) finish()
        draw(at)
        if (at !== Infinity) frame = requestAnimationFrame(step)
      }
      frame = requestAnimationFrame(step)
    }
    let view: IntersectionObserver | undefined
    if (at === Infinity) finish()
    else {
      view = new IntersectionObserver(
        ([entry]) => {
          if (!entry.isIntersecting) return
          view?.disconnect()
          play()
        },
        { threshold: 0.5 }
      )
      view.observe(el)
    }
    return () => {
      cancelAnimationFrame(frame)
      view?.disconnect()
      resize.disconnect()
      // Cut off partway (say another habit was checked): keep what had started.
      if (at > 0 && at !== Infinity) shown.current = now.map((v, i) => v && (starts.get(i) ?? 0) <= at)
    }
  }, [colors, on, seenKey])

  return (
    <div className={cn("w-full", className)} style={{ aspectRatio: `${MOSAIC_W} / ${MOSAIC_H}` }}>
      <canvas ref={canvas} role="img" aria-label={label} className="block" />
    </div>
  )
}

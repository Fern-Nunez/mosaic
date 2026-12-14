/**
 * A short full-screen celebration: confetti falling from the top and a few
 * fireworks bursting across the screen. Draws on a canvas laid over the
 * page (taps go straight through it) and removes itself when it's done.
 * Skipped for anyone who has reduced motion turned on.
 */

const COLORS = ["#2FA36B", "#F2B33D", "#4F7CF0", "#8B6CF0", "#EE6C4D", "#E2609A", "#22B3A6", "#ffffff"]
const MAX_DURATION = 7000 // ms, a safety stop; normally it ends once every piece has faded

type Bit = {
  x: number
  y: number
  vx: number
  vy: number
  color: string
  life: number // 1 → 0
  fade: number // life lost per frame
  kind: "confetti" | "spark"
  size: number
  spin: number
  angle: number
}

const pick = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)]

export function celebrate() {
  if (typeof window === "undefined") return
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return

  const canvas = document.createElement("canvas")
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const w = window.innerWidth
  const h = window.innerHeight
  canvas.width = w * dpr
  canvas.height = h * dpr
  Object.assign(canvas.style, {
    position: "fixed",
    inset: "0",
    width: `${w}px`,
    height: `${h}px`,
    pointerEvents: "none",
    zIndex: "200",
  })
  document.body.appendChild(canvas)
  const ctx = canvas.getContext("2d")
  if (!ctx) return canvas.remove()
  ctx.scale(dpr, dpr)

  const bits: Bit[] = []

  // Confetti: a shower from just above the top edge.
  for (let i = 0; i < 140; i++) {
    bits.push({
      x: Math.random() * w,
      y: -20 - Math.random() * h * 0.5,
      vx: (Math.random() - 0.5) * 3,
      vy: 2 + Math.random() * 3,
      color: pick(COLORS),
      life: 1,
      // Each piece fades out on its own over roughly 2-4 seconds.
      fade: 0.005 + Math.random() * 0.004,
      kind: "confetti",
      size: 5 + Math.random() * 5,
      spin: (Math.random() - 0.5) * 0.3,
      angle: Math.random() * Math.PI,
    })
  }

  // Fireworks: a few bursts, spaced out over the first second and a half.
  function burst(x: number, y: number) {
    const color = pick(COLORS)
    const count = 48
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2
      const speed = 2.5 + Math.random() * 2.5
      bits.push({
        x,
        y,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed,
        color: Math.random() < 0.8 ? color : "#ffffff",
        life: 1,
        fade: 0.014 + Math.random() * 0.01,
        kind: "spark",
        size: 2 + Math.random() * 1.5,
        spin: 0,
        angle: 0,
      })
    }
  }
  const timers = [0, 350, 700, 1050, 1400].map((delay) =>
    window.setTimeout(() => burst(w * (0.15 + Math.random() * 0.7), h * (0.12 + Math.random() * 0.35)), delay)
  )

  const start = performance.now()
  function frame(now: number) {
    if (!ctx) return
    ctx.clearRect(0, 0, w, h)
    for (const b of bits) {
      if (b.life <= 0) continue
      b.x += b.vx
      b.y += b.vy
      b.life -= b.fade
      ctx.globalAlpha = Math.max(b.life, 0)
      ctx.fillStyle = b.color
      if (b.kind === "confetti") {
        b.vx *= 0.99
        b.angle += b.spin
        ctx.save()
        ctx.translate(b.x, b.y)
        ctx.rotate(b.angle)
        // Flutter: the paper narrows as it turns.
        ctx.fillRect(-b.size / 2, -b.size / 4, b.size, (b.size / 2) * Math.abs(Math.cos(b.angle * 2)) + 1)
        ctx.restore()
      } else {
        b.vx *= 0.96
        b.vy = b.vy * 0.96 + 0.06 // drag, then a little gravity
        ctx.beginPath()
        ctx.arc(b.x, b.y, b.size, 0, Math.PI * 2)
        ctx.fill()
      }
    }
    // Keep going until the last burst has fired and every piece has faded.
    const bursting = now - start < 1500
    if ((bursting || bits.some((b) => b.life > 0)) && now - start < MAX_DURATION) requestAnimationFrame(frame)
    else {
      timers.forEach(clearTimeout)
      canvas.remove()
    }
  }
  requestAnimationFrame(frame)
}

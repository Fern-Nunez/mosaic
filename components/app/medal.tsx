"use client"

import * as React from "react"

import { CATEGORY_META } from "@/components/app/trends/meta"
import { MEDALS, type MedalTier, type MosaicSection } from "@/lib/app/mosaic"

/** Dark, middle and light tiles, and the icon, for no medal yet and then each one. */
const METALS = [
  ["#2A2A2D", "#333337", "#3D3D42", "#6B6B70"],
  ["#8A5430", "#C08457", "#E3B08A", "#3A2010"],
  ["#868C96", "#C2C7CF", "#EEF1F5", "#2B2F36"],
  ["#B8862B", "#F0BD4B", "#FFE29A", "#4A3208"],
  ["#4FA9C9", "#93DDF2", "#DDF7FF", "#0E3A4A"],
]

/** Below this the tiles would be specks, so it's drawn with fewer. */
const SMALL = 30
const STEP = Math.PI / 8

/** A point of the 64×64 drawing: how far from the middle, and how many 16ths of a turn. */
const at = (r: number, n: number) => `${(32 + r * Math.cos(n * STEP)).toFixed(2)},${(32 + r * Math.sin(n * STEP)).toFixed(2)}`

/** Mixes two #rrggbb colors. */
const mix = (a: string, b: string, k: number) =>
  `rgb(${[1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k)).join(" ")})`

/** Each tile's corners and how light it is (0 to 1), from the middle out. */
const tiles: [string, number][] = [[Array.from({ length: 16 }, (_, i) => at(i % 2 ? 17 : 11.5, i)).join(" "), 0.5]]
for (let n = 0; n < 16; n += 2) tiles.push([[at(23, n), at(17, n + 1), at(11, n), at(17, n - 1)].join(" "), n % 4 ? 0.95 : 0.7])
for (let n = 0; n < 16; n += 2) {
  tiles.push([[at(17, n + 1), at(23, n), at(31, n), at(30, n + 1)].join(" "), n % 4 ? 0.1 : 0.3])
  tiles.push([[at(17, n - 1), at(23, n), at(31, n), at(30, n - 1)].join(" "), n % 4 ? 0.3 : 0.1])
}

/** The same medal in nine tiles: one star, and the rim between its points. */
const smallTiles: [string, number][] = [[Array.from({ length: 16 }, (_, i) => at(i % 2 ? 16 : 30, i)).join(" "), 0.6]]
for (let n = 1; n < 16; n += 2) smallTiles.push([[at(18, n), at(31, n - 1), at(31, n), at(31, n + 1)].join(" "), 0.15])

/** A star of mosaic tiles for how often a section was logged lately. */
export function Medal({
  tier,
  section,
  size,
  popIn = false,
  className,
}: {
  tier: MedalTier
  section: MosaicSection
  size: number
  /** The tiles land one by one, from the middle out. */
  popIn?: boolean
  className?: string
}) {
  const svg = React.useRef<SVGSVGElement>(null)
  const [dark, mid, light, ink] = METALS[tier]
  const small = size < SMALL
  const Icon = CATEGORY_META[section].icon

  React.useLayoutEffect(() => {
    if (!popIn || !svg.current || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
    const running = Array.from(svg.current.querySelectorAll<SVGElement>("[data-tile]"), (el, i) =>
      el.animate(
        [
          { transform: "scale(0)", opacity: 0 },
          { transform: "scale(1.25)", opacity: 1, offset: 0.6 },
          { transform: "scale(1)", opacity: 1 },
        ],
        { duration: 420, delay: 180 + i * 45, easing: "ease-out", fill: "backwards" }
      )
    )
    return () => running.forEach((a) => a.cancel())
  }, [popIn, tier, section])

  const pop = { transformBox: "fill-box", transformOrigin: "center" } as const
  return (
    <svg ref={svg} width={size} height={size} viewBox="0 0 64 64" role="img" aria-label={tier ? `${MEDALS[tier - 1].name} medal` : "No medal yet"} className={className}>
      {(small ? smallTiles : tiles).map(([points, v]) => (
        <polygon
          key={points}
          data-tile
          points={points}
          fill={v < 0.5 ? mix(dark, mid, v * 2) : mix(mid, light, v * 2 - 1)}
          // The gaps between tiles.
          stroke="#0B0B0C"
          strokeWidth={small ? 2 : 1.2}
          strokeLinejoin="round"
          style={pop}
        />
      ))}
      {!small && (
        <g data-tile style={pop}>
          <Icon x={23.5} y={23.5} width={17} height={17} color={ink} strokeWidth={2.5} aria-hidden />
        </g>
      )}
    </svg>
  )
}

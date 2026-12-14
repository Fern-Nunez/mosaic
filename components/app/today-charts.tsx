"use client"

import Link from "next/link"
import { TrendingDown, TrendingUp } from "lucide-react"
import {
  CartesianGrid,
  Label,
  LabelList,
  Line,
  LineChart,
  PolarAngleAxis,
  PolarRadiusAxis,
  RadialBar,
  RadialBarChart,
  XAxis,
  YAxis,
} from "recharts"

import { ChartContainer, type ChartConfig } from "@/components/ui/chart"

const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
})

/** White card with the shadcn chart-card layout: title, subtitle, chart, footer. */
function ChartCard({
  href,
  title,
  subtitle,
  footer,
  footerNote,
  trend,
  children,
}: {
  href: string
  title: string
  subtitle?: string
  footer?: string
  footerNote?: string
  trend?: "up" | "down"
  children: React.ReactNode
}) {
  const TrendIcon = trend === "down" ? TrendingDown : TrendingUp
  return (
    <Link href={href} className="flex flex-col gap-4 glass rounded-2xl p-5 transition-transform active:scale-[0.985]">
      <div>
        <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">{title}</h2>
        {subtitle && <p className="text-sm text-neutral-500 dark:text-neutral-400">{subtitle}</p>}
      </div>
      {children}
      {(footer || footerNote) && (
        <div className="flex flex-col gap-1 text-sm">
          {footer && (
            <span className="flex items-center gap-2 font-medium text-neutral-900 dark:text-neutral-100">
              {footer}
              {trend && <TrendIcon className="size-4" />}
            </span>
          )}
          {footerNote && <span className="text-neutral-500 dark:text-neutral-400">{footerNote}</span>}
        </div>
      )}
    </Link>
  )
}

/* ------------------------------------------------- Calories: radial text */

// The calories ring's size; the protein ring is placed from these.
const RING_BOX = 196
const RING_OUTER = 92
const RING_INNER = 70

const caloriesConfig = {
  calories: { label: "Calories", color: "#F2B33D" },
} satisfies ChartConfig

export function CaloriesRadial({
  href,
  calories,
  goal,
  protein,
  proteinGoal,
  macros,
}: {
  href: string
  calories: number
  goal: number
  protein: number
  proteinGoal: number
  /** Thin bars under the rings, in the same colors as on Trends. */
  macros: Macro[]
}) {
  const safeGoal = Math.max(goal, 1)
  // The ring fills to the goal and stops; the number in the middle is real.
  const data = [{ name: "calories", value: Math.min(calories, safeGoal), fill: "var(--color-calories)" }]

  return (
    <ChartCard
      href={href}
      title="Macros"
    >
      {/* Pushed down off the title, with room under it too. */}
      <div style={{ position: "relative", marginTop: 16, marginBottom: 12 }}>
      <ProteinRing protein={protein} goal={proteinGoal} />
      <ChartContainer
        config={caloriesConfig}
        className="mx-auto aspect-square"
        style={{ height: RING_BOX, width: RING_BOX, aspectRatio: "1 / 1" }}
      >
        <RadialBarChart data={data} startAngle={90} endAngle={-270} innerRadius={RING_INNER} outerRadius={RING_OUTER}>
          <PolarAngleAxis type="number" domain={[0, safeGoal]} tick={false} axisLine={false} />
          <RadialBar dataKey="value" background cornerRadius={12} />
          <PolarRadiusAxis tick={false} tickLine={false} axisLine={false}>
            <Label
              content={({ viewBox }) => {
                if (viewBox && "cx" in viewBox && "cy" in viewBox) {
                  return (
                    <text x={viewBox.cx} y={viewBox.cy} textAnchor="middle" dominantBaseline="middle">
                      <tspan x={viewBox.cx} y={viewBox.cy} className="fill-neutral-900 dark:fill-neutral-100 text-4xl font-bold">
                        {calories.toLocaleString()}
                      </tspan>
                      <tspan x={viewBox.cx} y={(viewBox.cy || 0) + 26} className="fill-neutral-500 dark:fill-neutral-400 text-sm">
                        Calories
                      </tspan>
                    </text>
                  )
                }
              }}
            />
          </PolarRadiusAxis>
        </RadialBarChart>
      </ChartContainer>
      </div>
      <MacroBars macros={macros} />
    </ChartCard>
  )
}

type Macro = { label: string; grams: number; goal: number; color: string }

/**
 * Carbs, fat and fiber as three thin bars: name on the left, "120 / 350g"
 * on the right, a hairline track that fills to the goal and stops.
 * Inline styles, like the protein ring, so an old stylesheet can't break it.
 */
function MacroBars({ macros }: { macros: Macro[] }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 4 }}>
      {macros.map((m) => (
        <div key={m.label} style={{ display: "flex", flexDirection: "column", gap: 5 }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, lineHeight: 1 }}>
            <span style={{ color: "#a3a3a3" }}>{m.label}</span>
            <span style={{ color: "#d4d4d4", fontVariantNumeric: "tabular-nums" }}>
              {m.grams}
              <span style={{ color: "#737373" }}> / {m.goal}g</span>
            </span>
          </div>
          <div style={{ height: 3, borderRadius: 999, background: "rgb(255 255 255 / 0.07)", overflow: "hidden" }}>
            <div
              style={{
                height: "100%",
                width: `${Math.min(m.grams / Math.max(m.goal, 1), 1) * 100}%`,
                borderRadius: 999,
                background: m.color,
                transition: "width 600ms ease",
              }}
            />
          </div>
        </div>
      ))}
    </div>
  )
}

/**
 * The small blue ring up by the calories ring's top right: protein so far
 * against the goal. Fills to the goal and stops, like the calories ring.
 */
function ProteinRing({ protein, goal }: { protein: number; goal: number }) {
  const size = 58
  const stroke = 5
  // Tucked against the big ring's top right, on its 45° diagonal: out from
  // its center by its outer radius, a 6px gap, and this ring's radius.
  const reach = (RING_OUTER + 6 + size / 2) * Math.SQRT1_2
  const r = (size - stroke) / 2
  const length = 2 * Math.PI * r
  const share = Math.min(protein / Math.max(goal, 1), 1)
  return (
    // Laid out with inline styles so it can't fall apart if the phone is
    // served an older stylesheet.
    <div
      style={{ position: "absolute", top: RING_BOX / 2 - reach - size / 2, left: `calc(50% + ${reach - size / 2}px)`, zIndex: 10, width: size, height: size }}
      role="img"
      aria-label={`${Math.round(protein)} of ${goal} grams of protein`}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ transform: "rotate(-90deg)" }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgb(255 255 255 / 0.07)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="#4F7CF0"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={length}
          strokeDashoffset={length * (1 - share)}
          style={{ transition: "stroke-dashoffset 600ms ease" }}
        />
      </svg>
      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          lineHeight: 1,
        }}
      >
        <span style={{ fontSize: 12, fontWeight: 600, fontVariantNumeric: "tabular-nums", color: "#f5f5f5" }}>
          {Math.round(protein)}g
        </span>
        <span style={{ marginTop: 1, fontSize: 8, color: "#a3a3a3" }}>Protein</span>
      </div>
    </div>
  )
}

/* ---------------------------------------------- Money: horizontal bars */

export function MoneyBars({
  href,
  month,
  income,
  expense,
}: {
  href: string
  month: string
  income: number
  expense: number
}) {
  const saved = income - expense
  // Spending more than you made means you saved nothing, not a negative.
  const rows = [
    { label: "Income", value: income, color: "#2FA36B" },
    { label: "Spent", value: expense, color: "#EE6C4D" },
    { label: "Saved", value: Math.max(saved, 0), color: "#4F7CF0" },
  ]
  const max = Math.max(income, expense, 1)
  const rate = income > 0 ? Math.round((saved / income) * 100) : null

  return (
    <ChartCard
      href={href}
      title="Money"
      subtitle={`${month} so far`}
      footer={
        income === 0 && expense === 0
          ? "Nothing logged this month"
          : saved >= 0
            ? rate !== null
              ? `Saving ${rate}% of income`
              : `${usd.format(saved)} saved`
            : `${usd.format(Math.abs(saved))} more out than in`
      }
      trend={income === 0 && expense === 0 ? undefined : saved >= 0 ? "up" : "down"}
      footerNote="Income, spending, and what's left"
    >
      {/* Three columns on a baseline: amount on top, bar, label under it.
          A $0 column is a short stub so it still reads as "nothing". */}
      <div className="flex flex-col gap-2">
        <div className="flex h-[150px] items-end justify-around gap-4 border-b border-black/10 dark:border-white/15">
          {rows.map((r) => (
            <div key={r.label} className="flex h-full w-16 flex-col items-center justify-end gap-1.5">
              <span className="text-sm font-medium tabular-nums text-neutral-900 dark:text-neutral-100">{usd.format(r.value)}</span>
              <span
                className="w-full rounded-t-lg"
                style={{ height: `calc((100% - 1.75rem) * ${r.value / max})`, minHeight: 4, backgroundColor: r.color, opacity: r.value ? 1 : 0.35 }}
              />
            </div>
          ))}
        </div>
        <div className="flex justify-around gap-4">
          {rows.map((r) => (
            <span key={r.label} className="w-16 text-center text-sm text-neutral-500 dark:text-neutral-400">
              {r.label}
            </span>
          ))}
        </div>
      </div>
    </ChartCard>
  )
}

/* -------------------------------------------- Weight: line with labels */

const weightConfig = {
  weight: { label: "Weight", color: "#22B3A6" },
} satisfies ChartConfig

export type WeightPoint = { date: string; weight: number }

function shortDate(key: string) {
  return new Date(`${key}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" })
}

export function WeightLine({
  href,
  points,
  unit,
}: {
  href: string
  points: WeightPoint[]
  unit: string
}) {
  const data = points.map((p) => ({ ...p, label: shortDate(p.date) }))
  const first = points[0]
  const last = points[points.length - 1]
  const change = first && last ? Math.round((last.weight - first.weight) * 10) / 10 : 0

  if (points.length < 2) {
    return (
      <ChartCard
        href={href}
        title="Weight"
        subtitle={last ? `${last.weight} ${unit} on ${shortDate(last.date)}` : "No weigh-ins yet"}
        footerNote="Log a couple of weigh-ins to see a trend."
      >
        {null}
      </ChartCard>
    )
  }

  return (
    <ChartCard
      href={href}
      title="Weight"
      subtitle={`Last ${points.length} weigh-ins`}
      footer={
        change === 0
          ? `Holding at ${last.weight} ${unit}`
          : `${change > 0 ? "Up" : "Down"} ${Math.abs(change)} ${unit} since ${shortDate(first.date)}`
      }
      trend={change === 0 ? undefined : change > 0 ? "up" : "down"}
      footerNote={`Latest: ${last.weight} ${unit} on ${shortDate(last.date)}`}
    >
      <ChartContainer config={weightConfig} className="aspect-auto h-[180px] w-full">
        <LineChart data={data} margin={{ top: 24, left: 0, right: 0 }}>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} padding={{ left: 24, right: 24 }} />
          <YAxis hide domain={["dataMin - 1", "dataMax + 1"]} />
          <Line
            dataKey="weight"
            type="natural"
            stroke="var(--color-weight)"
            strokeWidth={2}
            dot={{ fill: "var(--color-weight)" }}
            activeDot={{ r: 6 }}
            isAnimationActive={false}
          >
            <LabelList position="top" offset={12} className="fill-neutral-900 dark:fill-neutral-100" fontSize={12} />
          </Line>
        </LineChart>
      </ChartContainer>
    </ChartCard>
  )
}

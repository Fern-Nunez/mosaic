"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  CircleEllipsis,
  MessageSquareMore,
  Plus,
  type LucideProps,
} from "lucide-react"

import { LogSheet } from "@/components/app/log/log-sheet"
import { OPEN_LOGGER_EVENT } from "@/components/app/quick-actions"
import { usePrefs } from "@/components/app/prefs-context"
import { QUICK_ACTIONS, type LoggerId } from "@/components/app/quick-actions"
import type { SectionId } from "@/lib/app/prefs"
import { cn } from "@/lib/utils"

// Colors straight from the Figma frames.
const GREEN = "#318E63"
const IDLE = "#AAAAAA"
// The bottom bar. Set inline rather than as a class so the color shows
// even if the phone is still holding an older copy of the stylesheet.
const BAR = "#18181a"
// Sits a bit above the bottom edge (and above the iPhone home bar).
const BAR_BOTTOM = "max(24px, calc(env(safe-area-inset-bottom) + 8px))"

// Drawn to match the Figma tab icons (lucide has no exact match).
function TodayIcon({ strokeWidth = 1.5, ...props }: LucideProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} {...props}>
      <rect x="3" y="4.5" width="8" height="6" rx="1.5" />
      <rect x="3" y="13.5" width="8" height="5" rx="1.5" />
      <rect x="14" y="7" width="7" height="11.5" rx="1.5" />
    </svg>
  )
}

function TrendsIcon({ strokeWidth = 1.5, ...props }: LucideProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} {...props}>
      <rect x="3.5" y="12" width="4" height="8.5" rx="1" />
      <rect x="10" y="8" width="4" height="12.5" rx="1" />
      <rect x="16.5" y="3.5" width="4" height="17" rx="1" />
    </svg>
  )
}

const TABS: {
  label: string
  href: string
  icon: React.ComponentType<LucideProps>
}[] = [
  { label: "Today", href: "/app", icon: TodayIcon },
  { label: "Trends", href: "/app/trends", icon: TrendsIcon },
  { label: "Insights", href: "/app/insights", icon: MessageSquareMore },
  { label: "Extras", href: "/app/more", icon: CircleEllipsis },
]

function isActive(pathname: string, href: string) {
  return href === "/app"
    ? pathname === "/app"
    : pathname === href || pathname.startsWith(`${href}/`)
}

/** Bottom navigation for /app: Today · Trends · (+) · Insights · More. */
const ACTION_SECTION: Partial<Record<LoggerId, SectionId>> = {
  money: "money",
  workout: "workout",
  journal: "journal",
  sleep: "sleep",
  weight: "weight",
  nutrition: "nutrition",
  supplement: "supplements",
}

export function TabBar({ userId }: { userId: string }) {
  const pathname = usePathname()
  const [menuOpen, setMenuOpen] = React.useState(false)
  const [logger, setLogger] = React.useState<LoggerId | null>(null)
  const [mealPhoto, setMealPhoto] = React.useState<File | null>(null)
  // Opened from inside the tap handler itself; phones only allow the camera
  // to open as a direct result of a tap.
  const cameraInput = React.useRef<HTMLInputElement>(null)
  const firstItemRef = React.useRef<HTMLButtonElement>(null)
  // Only move focus into the menu for keyboard users; on touch it would
  // just look like the first item is pre-selected.
  const openedByKeyboard = React.useRef(false)
  // Sections switched off in More drop out of the menu. Notes and Task stay.
  const { prefs } = usePrefs()
  const actions = QUICK_ACTIONS.filter((a) => {
    const section = ACTION_SECTION[a.id]
    return !section || !prefs.hiddenSections?.includes(section)
  })

  React.useEffect(() => {
    if (!menuOpen) return
    if (openedByKeyboard.current) firstItemRef.current?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [menuOpen])

  // Today's "Up next" card opens the workout logger through this event.
  React.useEffect(() => {
    const onOpen = (event: Event) => setLogger((event as CustomEvent<LoggerId>).detail)
    window.addEventListener(OPEN_LOGGER_EVENT, onOpen)
    return () => window.removeEventListener(OPEN_LOGGER_EVENT, onOpen)
  }, [])

  function openLogger(id: LoggerId) {
    setMenuOpen(false)
    if (id === "nutrition") {
      setMealPhoto(null)
      cameraInput.current?.click()
    }
    // The form opens underneath, so cancelling the camera still lets you
    // type the meal in.
    setLogger(id)
  }

  // The tab you tapped lights up right away, before the page arrives, and
  // tapping it again while it loads doesn't restart the navigation.
  const [pending, setPending] = React.useState<{ href: string; from: string } | null>(null)
  const pendingHref = pending && pending.from === pathname ? pending.href : null

  const tabLink = (tab: (typeof TABS)[number]) => {
    const active = isActive(pendingHref ?? pathname, tab.href)
    return (
      <Link
        key={tab.href}
        href={tab.href}
        onClick={(event) => {
          if (pendingHref === tab.href) event.preventDefault()
          else if (pathname !== tab.href) setPending({ href: tab.href, from: pathname })
        }}
        aria-label={tab.label}
        aria-current={active ? "page" : undefined}
        className="flex h-full flex-1 flex-col items-center justify-center gap-1.5 outline-none focus-visible:[&>svg]:scale-110"
      >
        <tab.icon
          className="size-[22px] transition-colors"
          strokeWidth={1.5}
          style={{ color: active ? GREEN : IDLE }}
        />
        <span
          aria-hidden
          className={cn(
            "size-1 rounded-full transition-opacity",
            active ? "opacity-100" : "opacity-0"
          )}
          style={{ backgroundColor: GREEN }}
        />
      </Link>
    )
  }

  return (
    <>
      {/* The page fades to its own background behind the bar, so cards
          scroll out of view before they touch it instead of blending in. */}
      <div
        aria-hidden
        className="pointer-events-none fixed inset-x-0 bottom-0 z-20 h-36 bg-gradient-to-t from-[#F4F4F4] from-30% to-transparent in-data-[keyboard=open]:hidden dark:from-[#0B0B0C]"
      />

      {/* The bar. It sits under the dim layer, so it dims with the page. */}
      <nav
        aria-label="Main"
        // Hidden while the phone keyboard is up (Insights sets data-keyboard).
        // A faint edge along the top (drop-shadow traces the shape, so it
        // follows the notch) plus a soft shadow: dark edge on light, light
        // edge on dark.
        className="fixed inset-x-3 z-30 mx-auto flex h-[60px] max-w-[420px] [filter:drop-shadow(0_-0.5px_0_rgb(0_0_0/0.08))_drop-shadow(0_6px_18px_rgb(0_0_0/0.14))] in-data-[keyboard=open]:hidden dark:[filter:drop-shadow(0_-1px_0_rgb(255_255_255/0.14))_drop-shadow(0_8px_24px_rgb(0_0_0/0.8))]"
        style={{ bottom: BAR_BOTTOM }}
      >
        {/* Two halves joined by a notch the round button sits in. */}
        <div className="flex flex-1 items-stretch rounded-l-[20px]" style={{ backgroundColor: BAR }}>
          {TABS.slice(0, 2).map(tabLink)}
        </div>
        <svg
          aria-hidden
          viewBox="0 0 120 60"
          // Overlaps each half by 1px so Safari can't leave a hairline
          // gap at the seams when the bar width isn't a whole pixel.
          className="relative -mx-px block h-[60px] w-[122px] shrink-0"
          preserveAspectRatio="none"
        >
          <path
            d="M0 0 C22 0 26 32 60 32 C94 32 98 0 120 0 V60 H0 Z"
            fill={BAR}
          />
        </svg>
        <div className="flex flex-1 items-stretch rounded-r-[20px]" style={{ backgroundColor: BAR }}>
          {TABS.slice(2).map(tabLink)}
        </div>
      </nav>

      {/* Dim, blurred layer behind the quick-log menu, so the page (tab bar
          included) goes soft and the menu is the only sharp thing. */}
      <div
        aria-hidden
        onClick={() => setMenuOpen(false)}
        className={cn(
          "fixed inset-0 z-40 bg-black/40 transition-opacity duration-200",
          menuOpen ? "opacity-100" : "pointer-events-none opacity-0"
        )}
        // Plain values (with the -webkit- copy for iPhone Safari) instead of
        // Tailwind's blur class, which builds the filter out of variables.
        style={{ backdropFilter: "blur(14px)", WebkitBackdropFilter: "blur(14px)" }}
      />

      {/* Above the dim layer: the quick-log grid and the round button, on
          the same footprint as the bar so the button lines up with the notch. */}
      <div
        className="pointer-events-none fixed inset-x-3 z-50 mx-auto h-[60px] max-w-[420px] in-data-[keyboard=open]:hidden"
        style={{ bottom: BAR_BOTTOM }}
      >
        {/* Its bottom edge runs through the center of the round button. */}
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Log something"
          aria-hidden={!menuOpen}
          inert={!menuOpen}
          className={cn(
            // Raised a little above the bar. No panel: the options float
            // right on the blurred page.
            "absolute inset-x-0 bottom-[70px] origin-bottom px-5 pt-5 pb-9 transition-all duration-200 ease-out",
            menuOpen
              ? "pointer-events-auto translate-y-0 scale-100 opacity-100"
              : "translate-y-3 scale-95 opacity-0"
          )}
        >
          {/* Columns size to their longest label and share the leftover space,
              so "Supplement" doesn't crowd the column next to it. */}
          <div className="grid grid-cols-[repeat(3,auto)] justify-between gap-y-1">
            {actions.map((action, index) => (
              <button
                key={action.id}
                ref={index === 0 ? firstItemRef : undefined}
                type="button"
                onClick={() => openLogger(action.id)}
                className="flex min-h-11 cursor-pointer items-center gap-2 rounded-full px-3 text-left text-[15px] text-white outline-none transition-colors active:bg-white/15 focus-visible:bg-white/15"
              >
                <action.icon className="size-4 shrink-0" strokeWidth={1.75} />
                <span className="whitespace-nowrap">{action.label}</span>
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={(event) => {
            // detail is 0 when the click came from Enter/Space, not a tap.
            openedByKeyboard.current = event.detail === 0
            setMenuOpen((open) => !open)
          }}
          aria-label={menuOpen ? "Close" : "Log something"}
          aria-expanded={menuOpen}
          className={cn(
            // Clear, frosted circle: whatever is behind it shows through
            // blurred, the same way the page does behind the open menu.
            "pointer-events-auto absolute top-0 left-1/2 flex size-[54px] -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border-[0.5px] border-white bg-transparent text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.3),0_8px_20px_-8px_rgb(0_0_0/0.6)] outline-none transition-transform active:scale-95 focus-visible:ring-2 focus-visible:ring-white/70"
          )}
          style={{ backdropFilter: "blur(14px)", WebkitBackdropFilter: "blur(14px)" }}
        >
          <Plus
            className={cn(
              "size-7 transition-transform duration-200",
              menuOpen && "rotate-45"
            )}
            strokeWidth={1.5}
          />
        </button>
      </div>

      <input
        ref={cameraInput}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        aria-hidden
        tabIndex={-1}
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ""
          if (file) setMealPhoto(file)
        }}
      />
      <LogSheet
        logger={logger}
        userId={userId}
        mealPhoto={mealPhoto}
        onClose={() => {
          setLogger(null)
          setMealPhoto(null)
        }}
      />
    </>
  )
}

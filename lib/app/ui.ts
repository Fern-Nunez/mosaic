// Shared class names for the /app screens.

/** The big serif page title, same on every tab (from the Trends Figma). */
export const PAGE_TITLE =
  "font-serif text-[46px] leading-[1] tracking-tight text-neutral-900 dark:text-neutral-100"

/** Insights' full-screen green wash. Shared with its loading screen. */
export const INSIGHTS_WASH =
  "pointer-events-none fixed inset-0 bg-[linear-gradient(180deg,#318E63_0%,#8DBFA5_38%,#D2E3DA_68%,#EEF0EF_88%)] dark:bg-[linear-gradient(180deg,#1E5E41_0%,#163A2A_35%,#0F1A15_65%,#0B0B0C_90%)]"

/** Where Insights' input sits: just above the tab bar and its round + button (tab-bar.tsx BAR_BOTTOM + bar + gap). */
export const COMPOSER_BOTTOM = "calc(max(24px, calc(env(safe-area-inset-bottom) + 8px)) + 110px)"

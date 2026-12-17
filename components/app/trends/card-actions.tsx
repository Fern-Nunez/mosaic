"use client"

import * as React from "react"
import Image from "next/image"
import { useRouter } from "next/navigation"
import { Dialog } from "@base-ui/react/dialog"
import { Check, EyeOff, ImageIcon, Trash2, X } from "lucide-react"

import { artChoices, artSrc, NO_ART } from "@/lib/app/card-art"
import { createClient } from "@/lib/supabase/client"
import { cn } from "@/lib/utils"

const option =
  "flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-full px-4 text-left text-[17px] text-white outline-none transition-colors active:bg-white/15 focus-visible:bg-white/15 disabled:opacity-50"

/**
 * Tapping a card blurs the whole page, like the + menu, and leaves just the
 * card at the top with what you can do to it in white underneath.
 */
export function CardActions({
  account,
  subscriptionCount,
  open,
  onClose,
  face,
  art,
  onPickArt,
  onHide,
  children,
}: {
  account: { id: string; name: string; account_type: string; connected: boolean }
  subscriptionCount: number
  open: boolean
  onClose: () => void
  /** The two colors of the card without a picture. */
  face: string[]
  /** The picture showing now, or null. */
  art: string | null
  /** Saves the picture; returns an error message or null. */
  onPickArt: (art: string) => Promise<string | null>
  /** Takes it off the Money page; returns an error message or null. */
  onHide: () => Promise<string | null>
  /** The card itself. */
  children: React.ReactNode
}) {
  const router = useRouter()
  const popup = React.useRef<HTMLDivElement>(null)
  const [confirming, setConfirming] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [picking, setPicking] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  function close() {
    setConfirming(false)
    setError(null)
    onClose()
  }

  async function pick(id: string) {
    setError(null)
    setBusy(true)
    const err = await onPickArt(id)
    setBusy(false)
    if (err) setError(err)
  }

  async function hide() {
    setError(null)
    setBusy(true)
    const err = await onHide()
    setBusy(false)
    if (err) return setError(err)
    close()
  }

  async function remove() {
    if (!confirming) return setConfirming(true)
    setBusy(true)
    setError(null)
    const { data, error: err } = await createClient().from("accounts").delete().eq("id", account.id).select("id")
    setBusy(false)
    if (err || !data?.length) return setError(err?.message ?? "Couldn't delete it. Try again.")
    close()
    router.refresh()
  }

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => !next && !busy && close()}
      // After the fade, so the list doesn't swap out while it's still visible.
      onOpenChangeComplete={(next) => !next && setPicking(false)}
    >
      <Dialog.Portal>
        {/* Same dim and blur as the + menu. */}
        <Dialog.Backdrop
          className="fixed inset-0 z-50 bg-black/40 transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0"
          style={{ backdropFilter: "blur(14px)", WebkitBackdropFilter: "blur(14px)" }}
        />
        <Dialog.Popup
          ref={popup}
          initialFocus={popup}
          className="fixed inset-x-0 z-50 mx-auto flex w-full max-w-[440px] flex-col gap-5 px-6 outline-none transition-all duration-200 ease-out data-ending-style:-translate-y-3 data-ending-style:opacity-0 data-starting-style:-translate-y-3 data-starting-style:opacity-0"
          style={{
            top: "max(32px, calc(env(safe-area-inset-top) + 16px))",
            maxHeight: "calc(100dvh - max(32px, calc(env(safe-area-inset-top) + 16px)))",
          }}
        >
          <Dialog.Title className="sr-only">{account.name}</Dialog.Title>
          <div className="shrink-0">{children}</div>
          {picking ? (
            <>
              <button type="button" onClick={() => setPicking(false)} className={cn(option, "shrink-0")}>
                <Check className="size-5 shrink-0" strokeWidth={1.75} />
                Done
              </button>
              {error && (
                <p role="alert" className="shrink-0 px-4 text-sm text-red-300">
                  {error}
                </p>
              )}
              <div
                className="-mx-2 -mt-2 grid min-h-0 grid-cols-2 gap-x-3 gap-y-4 overflow-y-auto overscroll-contain px-2 pt-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 32px)" }}
              >
                {[{ id: NO_ART, label: "Plain color" }, ...artChoices(account.account_type)].map((c) => {
                  const on = c.id === (art ?? NO_ART)
                  return (
                    <button
                      key={c.id}
                      type="button"
                      aria-pressed={on}
                      disabled={busy}
                      onClick={() => pick(c.id)}
                      className="cursor-pointer text-left outline-none transition-transform active:scale-[0.97]"
                    >
                      <span
                        className={cn(
                          "relative block aspect-[1.586] w-full overflow-hidden rounded-[10px]",
                          on && "outline-2 outline-offset-2 outline-white"
                        )}
                        style={c.id === NO_ART ? { background: `linear-gradient(135deg, ${face[0]} 0%, ${face[1]} 100%)` } : undefined}
                      >
                        {c.id !== NO_ART && <Image src={artSrc(c.id)} alt="" fill unoptimized draggable={false} className="object-cover" />}
                      </span>
                      <span className="mt-1.5 block truncate px-0.5 text-[13px] text-white/85">{c.label}</span>
                    </button>
                  )
                })}
              </div>
            </>
          ) : (
          <div className="flex flex-col gap-1">
            <button
              type="button"
              onClick={() => {
                setConfirming(false)
                setError(null)
                setPicking(true)
              }}
              disabled={busy}
              className={option}
            >
              <ImageIcon className="size-5 shrink-0" strokeWidth={1.75} />
              Change picture
            </button>
            <button type="button" onClick={hide} disabled={busy} className={option}>
              <EyeOff className="size-5 shrink-0" strokeWidth={1.75} />
              Hide
            </button>
            {account.connected ? (
              <p className="px-4 pb-2 text-sm text-white/80">
                This one comes from your bank, so it can&apos;t be deleted while the bank is connected. Hide it instead, or
                disconnect the bank in Money settings.
              </p>
            ) : (
              <>
                <button type="button" onClick={remove} disabled={busy} className={option}>
                  <Trash2 className="size-5 shrink-0" strokeWidth={1.75} />
                  {busy ? "Deleting…" : confirming ? "Tap again to delete" : "Delete"}
                </button>
                {confirming && (
                  <p className="px-4 pb-2 text-sm text-white/80">
                    This can&apos;t be undone. Your transactions stay.
                    {subscriptionCount > 0 &&
                      ` Its ${subscriptionCount === 1 ? "subscription" : `${subscriptionCount} subscriptions`} won't show on this page anymore.`}
                  </p>
                )}
              </>
            )}
            <button type="button" onClick={close} disabled={busy} className={option}>
              <X className="size-5 shrink-0" strokeWidth={1.75} />
              Cancel
            </button>
            {error && (
              <p role="alert" className="px-4 text-sm text-red-300">
                {error}
              </p>
            )}
          </div>
          )}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

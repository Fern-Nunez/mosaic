// Pictures for the cards on the Money page. Files are in public/images/cards.

export type CardArt = { id: string; label: string; /** Debit cards and investing accounts. */ bank?: boolean }

/** Saved when you'd rather have Mosaic's own colored card than a picture. */
export const NO_ART = "none"

export const CARD_ART: CardArt[] = [
  { id: "amex-centurion", label: "Amex Black" },
  { id: "amex-platinum", label: "Amex Platinum" },
  { id: "amex-gold", label: "Amex Gold" },
  { id: "amex-green", label: "Amex Green" },
  { id: "amex-blue-preferred", label: "Blue Cash Preferred" },
  { id: "amex-blue-everyday", label: "Blue Cash Everyday" },
  { id: "robinhood-gold", label: "Robinhood Gold" },
  { id: "apple-card", label: "Apple Card" },
  { id: "chase-sapphire-reserve", label: "Sapphire Reserve" },
  { id: "chase-sapphire-preferred", label: "Sapphire Preferred" },
  { id: "chase-freedom-unlimited", label: "Freedom Unlimited" },
  { id: "chase-freedom-flex", label: "Freedom Flex" },
  { id: "chase-slate", label: "Chase Slate" },
  { id: "chase-united-explorer", label: "United Explorer" },
  { id: "capital-one-venture-x", label: "Venture X" },
  { id: "capital-one-venture", label: "Venture" },
  { id: "capital-one-savor", label: "Savor" },
  { id: "capital-one-quicksilver", label: "Quicksilver" },
  { id: "capital-one-platinum", label: "Capital One Platinum" },
  { id: "citi-double-cash", label: "Citi Double Cash" },
  { id: "citi-strata", label: "Citi Strata" },
  { id: "discover-it", label: "Discover it" },
  { id: "discover-it-student", label: "Discover it Student" },
  { id: "wells-fargo-active-cash", label: "Active Cash" },
  { id: "wells-fargo-autograph", label: "Autograph" },
  { id: "wells-fargo-autograph-journey", label: "Autograph Journey" },
  { id: "chase-debit", label: "Chase Debit", bank: true },
  { id: "robinhood-debit", label: "Robinhood Debit", bank: true },
  { id: "robinhood-investing", label: "Robinhood Investing", bank: true },
  { id: "capital-one-debit", label: "Capital One Debit", bank: true },
  { id: "wells-fargo-debit", label: "Wells Fargo Debit", bank: true },
  { id: "sofi-debit", label: "SoFi Debit", bank: true },
]

/** Every picture, with the kind that fits this account first. */
export function artChoices(accountType: string): CardArt[] {
  const bank = accountType !== "credit_card"
  return [...CARD_ART.filter((a) => Boolean(a.bank) === bank), ...CARD_ART.filter((a) => Boolean(a.bank) !== bank)]
}

/** Bump the number when the files change, so phones don't keep old copies. */
export const artSrc = (id: string) => `/images/cards/${id}.webp?v=2`

const DEBIT: [RegExp, string][] = [
  [/chase/, "chase-debit"],
  [/robinhood/, "robinhood-debit"],
  [/capital one/, "capital-one-debit"],
  [/wells fargo/, "wells-fargo-debit"],
  [/sofi/, "sofi-debit"],
]
const INVESTING: [RegExp, string][] = [[/robinhood/, "robinhood-investing"]]

/** Credit cards. First match wins, so the longer name of a pair comes first. */
const CREDIT: [RegExp, string][] = [
  [/robinhood/, "robinhood-gold"],
  [/apple card/, "apple-card"],
  [/centurion|(amex|american express).*black/, "amex-centurion"],
  [/(amex|american express).*platinum/, "amex-platinum"],
  [/(amex|american express).*gold/, "amex-gold"],
  [/(amex|american express).*green/, "amex-green"],
  [/blue cash preferred/, "amex-blue-preferred"],
  [/blue cash/, "amex-blue-everyday"],
  [/sapphire reserve/, "chase-sapphire-reserve"],
  [/sapphire/, "chase-sapphire-preferred"],
  [/freedom flex/, "chase-freedom-flex"],
  [/freedom/, "chase-freedom-unlimited"],
  [/chase.*slate/, "chase-slate"],
  [/united.*explorer/, "chase-united-explorer"],
  [/venture ?x/, "capital-one-venture-x"],
  [/capital one.*venture/, "capital-one-venture"],
  [/savor/, "capital-one-savor"],
  [/quicksilver/, "capital-one-quicksilver"],
  [/capital one.*platinum/, "capital-one-platinum"],
  [/double cash/, "citi-double-cash"],
  [/citi.*strata/, "citi-strata"],
  [/discover.*student/, "discover-it-student"],
  [/discover/, "discover-it"],
  [/active cash/, "wells-fargo-active-cash"],
  [/autograph journey/, "wells-fargo-autograph-journey"],
  [/wells fargo.*autograph/, "wells-fargo-autograph"],
]

/**
 * The picture to show: the one picked, else a guess from the card's name.
 * Null means Mosaic's own colored card.
 */
export function cardArt(
  account: { name: string; institution: string | null; account_type: string },
  picked: string | undefined
): string | null {
  if (picked === NO_ART) return null
  if (picked && CARD_ART.some((a) => a.id === picked)) return picked
  const matches = { credit_card: CREDIT, checking: DEBIT, debit: DEBIT, investment: INVESTING }[account.account_type]
  const text = `${account.institution ?? ""} ${account.name}`.toLowerCase()
  return matches?.find(([re]) => re.test(text))?.[1] ?? null
}

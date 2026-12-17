import "server-only"

/**
 * Automatic money isn't open to everyone yet. Only the emails in
 * PLAID_ALLOWED_EMAILS (comma separated) can see or use it; with none set,
 * nobody can.
 */
export function canUsePlaid(user: { email?: string | null }): boolean {
  const email = user.email?.trim().toLowerCase()
  if (!email) return false
  return (process.env.PLAID_ALLOWED_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .includes(email)
}

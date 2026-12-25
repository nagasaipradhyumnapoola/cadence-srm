/**
 * The local scraper database on this PC belongs to one student.
 * Only the account named in LOCAL_PORTAL_OWNER_EMAIL may import from it.
 * Unset (the default) means nobody can, so one student's records never reach another account.
 */
export function isLocalPortalOwner(
  user: { email?: string | null; email_confirmed_at?: string | null } | null | undefined
): boolean {
  if (process.env.VERCEL) return false;
  const owner = process.env.LOCAL_PORTAL_OWNER_EMAIL?.trim().toLowerCase();
  // An unconfirmed address proves nothing about who signed up with it.
  return Boolean(owner && user?.email_confirmed_at && user.email?.trim().toLowerCase() === owner);
}

export const LOCAL_SYNC_DISABLED =
  "Automatic portal sync is off. Use Connect SRM to copy your pages from the portal into Cadence.";

// Telling "you're offline" apart from other errors.
// React Native's fetch throws "Network request failed" when there's no
// connection; browsers and some libraries say "Failed to fetch". Supabase
// passes those messages through inside its own error objects.

const OFFLINE = /network request failed|failed to fetch|network error|internet connection appears to be offline|unable to resolve host/i;

export function isOfflineError(e: unknown): boolean {
  if (!e || typeof e !== 'object') return false;
  const message = (e as { message?: unknown }).message;
  return typeof message === 'string' && OFFLINE.test(message);
}

export const OFFLINE_STICKERS = 'You’re offline: stickers need internet.';

/**
 * Turns any error into one short sentence for a toast, instead of showing the
 * raw database message ("relation ... does not exist"). `fallback` is what to
 * say when the error is none of the known kinds, e.g. "Could not save."
 */
export function friendlyError(e: unknown, fallback: string): string {
  if (isOfflineError(e)) return 'You’re offline. Try again when you have internet.';
  if (!e || typeof e !== 'object') return fallback;
  const { code, message } = e as { code?: unknown; message?: unknown };
  const text = typeof message === 'string' ? message : '';
  // PGRST204/205 = column/table missing from the API's schema cache; 42P01/42703 = missing table/column.
  if (code === 'PGRST204' || code === 'PGRST205' || code === '42P01' || code === '42703' || /schema cache/i.test(text)) {
    return 'The database needs an update: run the latest file in supabase/migrations.';
  }
  if (/jwt expired|invalid jwt|refresh token/i.test(text)) return 'Your sign-in expired. Sign out and in again.';
  if (code === '23514' || code === '23502') return 'One of the values is out of range. Check the form and try again.';
  if (code === '42501') return 'Not allowed. Sign out and in again.';
  return fallback;
}

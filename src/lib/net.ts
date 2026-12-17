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

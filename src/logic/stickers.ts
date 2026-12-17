import type { Sticker } from '../lib/types';

/**
 * A small, fast "hash": turns text into a number that is always the same for
 * the same text (FNV-1a). Used so a day key always picks the same sticker.
 */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0; // ">>> 0" keeps it a positive whole number
  }
  return h;
}

/**
 * The sticker of the day.
 *  - Same day → same sticker, all day, on every screen (no randomness).
 *  - Stickers tagged with the current season are preferred; if there are
 *    none, any sticker can be picked.
 *  - Sorted by id first, so the order they arrive from Supabase doesn't matter.
 * Returns null when there are no stickers yet.
 */
export function stickerForDay(stickers: Sticker[], dayKey: string, season: number): Sticker | null {
  if (stickers.length === 0) return null;
  const seasonal = stickers.filter((s) => s.season === season);
  const pool = (seasonal.length ? seasonal : stickers).slice().sort((a, b) => (a.id < b.id ? -1 : 1));
  return pool[hash(dayKey) % pool.length];
}

/** Openverse: a free, open search engine for openly licensed images. No key needed. */
export const OPENVERSE = 'https://api.openverse.org/v1/images/';

/**
 * Licences we search: CC0 and Public Domain (free for anything), and CC BY
 * (free too, but the creator must be credited, which the Stickers screen does).
 */
export const STICKER_LICENSES = 'cc0,pdm,by';

/** The search URL for a sticker query. `transparent` asks for PNGs (often cut-outs). */
export function stickerSearchUrl(query: string, opts: { transparent: boolean; page: number }): string {
  const params = new URLSearchParams({
    q: query.trim(),
    license: STICKER_LICENSES,
    size: 'large',   // good quality only
    mature: 'false', // no adult content
    page_size: '20',
    page: String(opts.page),
  });
  if (opts.transparent) params.set('extension', 'png');
  return `${OPENVERSE}?${params.toString()}`;
}

/**
 * Stickers must never be images of the TV show, its characters or its cast
 * (see CLAUDE.md, "Theme rules"). Searches naming them are blocked before
 * anything is fetched.
 */
const BLOCKED = [
  'friends', 'central perk', 'monica', 'rachel', 'phoebe', 'joey', 'chandler', 'ross geller',
  'geller', 'bing', 'buffay', 'tribbiani', 'aniston', 'courteney', 'kudrow', 'leblanc',
  'matthew perry', 'schwimmer', 'gunther',
];

export function isBlockedQuery(query: string): boolean {
  const q = ` ${query.toLowerCase().replace(/[^a-z\s]/g, ' ').replace(/\s+/g, ' ')} `;
  return BLOCKED.some((word) => q.includes(` ${word} `));
}

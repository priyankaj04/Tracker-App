// The sticker for any day, plus the link to show it.
// Used by Home (today), the check-in (today) and History (the day you pick).
import { useMemo } from 'react';
import type { Sticker } from '../lib/types';
import { seasonInfo, totalCups } from '../logic/rewards';
import { stickerForDay } from '../logic/stickers';
import { useApp } from './AppData';

export function useStickerOfDay(day: string): { sticker: Sticker | null; uri: string | null } {
  const { stickers, stickerLinks, logs } = useApp();
  return useMemo(() => {
    // The season you were in ON that day: cups earned up to and including it.
    const season = seasonInfo(totalCups(logs.filter((l) => l.logDate <= day))).season;
    const sticker = stickerForDay(stickers, day, season);
    return { sticker, uri: sticker ? stickerLinks[sticker.path] ?? null : null };
  }, [stickers, stickerLinks, logs, day]);
}

# Phase 2 plan

Three releases. Each one: migration SQL → logic + tests → screens → checks → docs → owner installs it and tries it for a few days.

---

## Release 2.1: Make it stick

### Features
1. **Setup quiz** (`app/setup/index.tsx`, one question per step, progress bar 1–6). It asks:
   - wake time (weekdays and weekends)
   - college or work hours (creates `fixed_blocks`)
   - sleep time
   - goals (free text, plus target weight optional)
   - days per week for each starter habit
   - coach for each habit

   It shows on first launch when the profile has `onboarded = false`, and can be re-run from the Habits tab. Ends by rebuilding today's plan.
2. **Morning check-in** (`app/checkin.tsx`). Energy: Drained / Low / Okay / Great. On Drained or Low, offer to switch non-priority planned habits to their `miniVersion`. Opened from a 1-tap card on Home before noon if no check-in today.
3. **Mini logging.** The Log screen gets a "Did the mini version" option. Mini logs count for streaks, earn 1 cup (no bonuses) and show "MINI" in History.
4. **Stickers from a free image search** (changed from "her gallery" at the owner's request).
   - Search Openverse for openly licensed images (CC0, public domain, CC BY) inside the app. Searches naming the show, its characters or cast are blocked.
   - Shrink them with `expo-image-manipulator` (max 1080 px wide; PNG cut-outs stay PNG).
   - Upload to a Supabase Storage bucket `stickers` (private, path `<user_id>/<uuid>.jpg`).
   - Show them via signed URLs.
   - Optional `season` tag. Home shows "sticker of the day": the same sticker all day, chosen deterministically from the day key, preferring the current season's tag.
   - History shows that day's sticker.
   - Manage stickers in a Stickers section on the Habits tab.

### Migration `supabase/migrations/2_1.sql`
```sql
alter table public.profiles add column if not exists onboarded boolean not null default false;
alter table public.profiles add column if not exists weekend_wake_time time;
alter table public.habits  add column if not exists priority boolean not null default false;
alter table public.logs    add column if not exists is_mini boolean not null default false;

create table if not exists public.checkins (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  day date not null,
  energy text not null check (energy in ('drained','low','okay','great')),
  created_at timestamptz not null default now(),
  primary key (user_id, day)
);
create table if not exists public.stickers (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  path text not null,            -- storage path in bucket 'stickers'
  season int check (season between 1 and 10),
  created_at timestamptz not null default now()
);
-- RLS "own rows" on checkins + stickers (same pattern as schema.sql)
-- Storage: create private bucket 'stickers'; policies allowing select/insert/delete
-- where (storage.foldername(name))[1] = auth.uid()::text
```

### Logic and tests
- `stickerForDay(stickers, dayKey, season)` returns the same sticker for the same day. It prefers the current season's tag and returns null when there are none.
- `cupsForLog`: a mini log gives 1 cup.
- `applyEnergy(planItems, habits, energy)` returns which habits switch to mini. Priority habits never switch.
- The quiz answers become a profile plus fixed blocks (a pure function).

### Packages
`npx expo install expo-image-manipulator expo-image expo-file-system` (no image picker: stickers come from the search)

---

## Release 2.2: See your progress

### Features
1. **Stats tab** (`app/(tabs)/stats.tsx`), with a Week / Month / Season switch:
   - "Showed up" %: planned habits done ÷ planned.
   - A month calendar of done-per-day in lilac shades.
   - Hours per habit (horizontal bars).
   - Best time slot: the 2-hour window with the highest on-time completion.
   - Most-skipped habit and its usual weekday.
   - Weight trend (line) from habits with unit `kg`.

   Use `react-native-svg` for charts. No chart library.
2. **Café** (`app/cafe.tsx`):
   - Rewards she creates: a name, a cost in cups, and whether it's a real treat or a streak pass.
   - Buying a reward subtracts cups.
   - **"We were on a break" pass** (150 cups): freezes one missed day. `currentStreak` treats days in `streak_freezes` as active.
   - Episode badges at 7 / 30 / 50 / 100 days of a habit.
3. **Weekly recap** (`app/recap.tsx`): last week's numbers, best day, new badges. A local notification every Sunday at 7 PM.

### Migration `2_2.sql`
Tables: `rewards`, `purchases`, `streak_freezes`.
- `rewards`: id, user_id, name, cost, kind ('treat'|'freeze'), archived.
- `purchases`: id, user_id, reward_id, cups, created_at.
- `streak_freezes`: user_id, day, primary key (user_id, day).

All with RLS "own rows".

### Logic and tests
- Cup balance = earned − spent.
- Streak with freezes.
- Showed-up %, best slot, most-skipped and recap numbers, all pure functions taking logs, plans and habits.

---

## Release 2.3: Money and the widget

### Features
1. **Money tab** (`app/(tabs)/money.tsx`):
   - Add an expense or income: amount ₹, category, note, date.
   - Monthly budgets per category.
   - "Left to spend", with a pace check against the day of the month.
   - A savings goal with progress. Every ₹500 saved also earns 10 cups.
   - Subscriptions list with a reminder 2 days before renewal.

   All writes go through the outbox.
2. **Home screen widget** with `react-native-android-widget`: streak, the next planned habit, and a "Log" button that deep-links to `showup://log/<habitId>`.
   - It needs the config plugin in `app.json` and only works in an EAS build.
   - The widget reads a small snapshot (streak, next habit, cups) that the app writes to AsyncStorage on every change.

### Migration `2_3.sql`
Tables: `transactions`, `budgets`, `savings_goals`, `subscriptions`.
- `transactions`: id uuid PK made on the phone, amount numeric, kind, category, note, txn_date, source default 'manual'.
- `budgets`: month, category, amount.

All with RLS "own rows".

### Tests
Month totals per category, pace ("on pace / over"), savings cups, and the next renewal date.

---

## Definition of done (every release)
- [ ] Migration runs twice without error (uses `if not exists`)
- [ ] `npm run typecheck` passes
- [ ] `npm test` passes, with new tests for every new rule
- [ ] `npx expo export --platform android` succeeds
- [ ] `docs/HOW-IT-WORKS.md` has a section for the release (data flow of one new feature); `docs/GLOSSARY.md` has new terms
- [ ] README "What works" table updated
- [ ] Owner told exactly which SQL file to run and to rebuild with EAS

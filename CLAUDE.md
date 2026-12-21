# CLAUDE.md: Show Up ("The One Where I Show Up")

Personal habit and routine tracker for Android. Owner: Priyanka, who is learning TypeScript; she is new to JavaScript.

## Stack
- Expo SDK 58, React Native 0.88, React 19, TypeScript (strict), Expo Router (file-based routes in `app/`)
- Supabase: Postgres + Auth + Storage. Schema in `supabase/schema.sql`; new changes go in `supabase/migrations/`
- AsyncStorage holds only the offline outbox (`src/data/queue.ts`), the running timer and the auth session. **Everything else lives in Supabase.**

## Commands
- `npm install --legacy-peer-deps` (the flag is required: react-dom peer conflict from expo-router)
- `npx expo install <pkg>` to add Expo/native packages (picks versions matching SDK 58)
- `npm run typecheck`: app + scripts
- `npm test`: logic tests in `scripts/test-logic.ts` (run with tsx)
- `npx expo export --platform android`: proves the Android bundle builds
- `eas build -p android --profile preview`: installable APK (the widget and notification buttons need this, not Expo Go)

## Architecture (keep it this way)
- `src/logic/`: **pure functions only** (no React, no Supabase, no Date.now() unless passed in). Every new rule gets tests in `scripts/test-logic.ts` first.
- `src/data/api.ts` = reads. `src/data/queue.ts` = **all writes** go through the outbox so they work offline. Ids are made on the phone (`expo-crypto` randomUUID) and writes are idempotent (upsert on id, or unique keys treating error 23505 as success).
- `src/data/mappers.ts`: snake_case rows ⇄ camelCase types. Types live in `src/lib/types.ts`.
- `src/state/AppData.tsx`: one context; screens call `useApp()`. Optimistic updates first, then enqueue.
- `day_plans` are **append-only versions**: never UPDATE or DELETE plan rows (RLS forbids it).
- Times in plans are minutes after midnight. Day keys are local `YYYY-MM-DD` from `dayKey()`, never `toISOString()`.
- UI: reuse `src/components/ui.tsx` and `src/theme.ts`. Pastel per coach, cream background `#FFFBF5`, ink `#2B2340`, ONE orange accent button (`#E8774A`) per screen, Lilita One only for titles and big numbers, Nunito for everything else. Touch targets ≥ 44px. No emoji as icons (inline SVG via react-native-svg).
- Design reference: the mockup canvas (21 screens) the owner has open on claude.ai. Match it, except Home and the tab bar (changed on purpose in 3.3).

## Theme rules (important)
- Coaches use the first names Monica, Rachel, Phoebe, Joey, Chandler, Ross. **Write all coach lines fresh.** Never quote lines, catchphrases or song lyrics from the TV show.
- **Never** bundle, draw or download images of the show's characters, actors or scenes. Claude never sources, downloads or uploads such images itself. (The one exception is the app icon, which the owner supplied herself.) Stickers come from (a) images the owner adds herself: "Add from my phone" (gallery picker) or `npm run stickers:upload -- <folder>`, stored privately in her own bucket folder, license `personal`; or (b) the in-app Openverse search of openly licensed images (CC0, public domain, CC BY), where searches naming the show, its characters or cast are blocked (`isBlockedQuery` in `src/logic/stickers.ts`). CC BY stickers must show their creator credit.
- Episode-title format "The One Where/With …" is fine.

## How to work with the owner
- **Discuss before building anything new or visual.** She dislikes surprise designs. Confirm scope at the start of each release.
- Explain as you go: what each new file does, non-obvious syntax, how data flows. Update `docs/HOW-IT-WORKS.md` and `docs/GLOSSARY.md` with every release.
- A release is done only when `npm run typecheck`, `npm test` and `npx expo export --platform android` all pass. Report the real output.
- Never put secrets in code. `.env` holds `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` and is git-ignored.

## Current status
- Pay later (credit) from SMS: built. `src/logic/credit.ts` (`classifySms`, `parseDueDate`, `creditSummary`, `creditInsights`), table `credit_events` (migration `supabase/migrations/3_credit.sql`), state `credits`/`saveCredits`/`markCreditPaid` in `src/state/Money.tsx`, Money tab "Pay later" card + `app/credit.tsx` page. Rule: a credit purchase counts as spent the day you buy; repayments only mark bills paid. Read from `CREDIT_START_DAY` (2026-12-20). Patterns are guesses until real SMS samples are added as tests.
- Release 3.3 (polish): built. Habits and fixed times now go through the outbox (`saveHabits`, `archiveHabit`, `saveBlock`, `deleteBlock` in AppData). `friendlyError()` in `src/lib/net.ts` for every toast. Sheets: `dirty` + `useEdited()` ask before discarding, swipe down to close. `src/logic/layout.ts` + `useTabBar()`/`<TabSpacer />` place everything around the floating tab bar. **Home and the tab bar intentionally differ from mockup 1** (owner's choice): lineup first, "Needs you" row (`homeNotices`), labelled tabs, `TimerBar`, loading skeleton, long-press lineup menu. `@expo/ui` (native, needs the EAS build) gives Material time/date pickers (`src/components/pickers.tsx`) and the menu. Theme tokens `onPastel`, `strong`, `colors.border`, `colors.danger`: no raw hex in screens. `userInterfaceStyle: light`. Reduce motion respected (`prefersReducedMotion`). versionCode 7.
- Phase 1: done and running on her phone.
- Phase 2: follow `docs/PHASE2-PLAN.md`, one release at a time (2.1 → 2.2 → 2.3), each shipped and tried on her phone before the next.
- Release 3.2: built (automatic logging from Health Connect, bank SMS and Gmail receipts, logged straight away with Undo in the Inbox; `src/data/auto.ts`, `src/state/Auto.tsx`, local native module `modules/sms-inbox`; claims in `auto_seen`). Migration `supabase/migrations/3_auto.sql`. Sounds (`scripts/make-sounds.py` makes `assets/sounds/*.wav`) + haptics in `src/lib/effects.ts`; `celebrate()` + confetti + Undo toasts in feedback.tsx; motion helpers in `src/components/motion.tsx`; animated flame; splash icon + intro (`src/components/intro.tsx`). Auto sources need the EAS build; Gmail also needs a Google Cloud OAuth client (docs/AUTO-LOGGING.md). App icon: the owner's own image `assets/icon.jpg` (she supplied it herself for personal use), cropped to `assets/icon.png` and the adaptive foreground on white; no monochrome icon.
- Phase 3 part 2: built (Café + Break day pass + badges, weekly script with Monica's approve-first changes, Inbox, calendar + modes, goals with predictions, progress gallery + insights, weekly recap / season so far, internship prep). Migration `supabase/migrations/3_more.sql`. State in `src/state/Extras.tsx`. The outbox now skips writes the server rejects (e.g. a table not migrated yet) instead of blocking the queue. Calendar uses `expo-calendar/legacy` (the new API throws on the old functions). Not built: widget, auto-log sources, recordings, desktop.
- Phase 3 part 1: built (dialogs + toasts via `src/components/feedback.tsx`, mockup tab bar Home · Plan · + · Money · Stats, Home/Plan/History/Stats/Habits/Settings to the mockups, Money + Budgets + subscriptions). Migration `supabase/migrations/3_money.sql`. Mockups: `docs/design/The One Where I Show Up — app mockups.html` (21 boards); match them exactly. Settings is dark (board 20). Café, recap, widget not built yet.
- Release 2.1: built (setup quiz, morning check-in, mini logging, Openverse stickers). Migrations `supabase/migrations/2_1.sql` then `2_1b.sql`. MINI tags are derived from today's `checkins` row (`effectiveItems`), never stored in plans. Design reference for screens: `docs/design/*.dc.html`.

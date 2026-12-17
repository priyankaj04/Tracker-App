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
- Design reference: the mockup canvas (21 screens) the owner has open on claude.ai. Match it.

## Theme rules (important)
- Coaches use the first names Monica, Rachel, Phoebe, Joey, Chandler, Ross. **Write all coach lines fresh.** Never quote lines, catchphrases or song lyrics from the TV show.
- **Never** bundle, draw or download images of the show's characters, actors or scenes. Stickers come only from images the owner picks from her own phone (see Phase 2.1).
- Episode-title format "The One Where/With …" is fine.

## How to work with the owner
- **Discuss before building anything new or visual.** She dislikes surprise designs. Confirm scope at the start of each release.
- Explain as you go: what each new file does, non-obvious syntax, how data flows. Update `docs/HOW-IT-WORKS.md` and `docs/GLOSSARY.md` with every release.
- A release is done only when `npm run typecheck`, `npm test` and `npx expo export --platform android` all pass. Report the real output.
- Never put secrets in code. `.env` holds `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` and is git-ignored.

## Current status
- Phase 1: done and running on her phone.
- Phase 2: follow `docs/PHASE2-PLAN.md`, one release at a time (2.1 → 2.2 → 2.3), each shipped and tried on her phone before the next.

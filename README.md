# The One Where I Show Up

A habit and routine tracker for Android, built with **Expo (React Native) + TypeScript + Supabase**.

What works in Phase 1:

| Feature | Where |
|---|---|
| Sign in / create account | `app/sign-in.tsx` |
| Home: streak, season, cups, stats, today's lineup, episode title | `app/(tabs)/index.tsx` |
| Log a habit three ways: tap, amount, timer (the timer survives closing the app) | `app/log/[habitId].tsx` |
| Day plan fitted around your fixed times; tap a habit, move it ±15 min, Save | `app/(tabs)/plan.tsx` |
| Every saved plan kept as a new version; History compares plan vs actual | `app/(tabs)/history.tsx` |
| Add/edit habits, fixed times (college), wake and sleep times | `app/(tabs)/habits.tsx` |
| Reminders with **Done · Start timer · Snooze 15** buttons | `src/notifications.ts` |
| Works offline: changes wait in a small outbox and sync later | `src/data/queue.ts` |

What's new in Release 2.1 ("Make it stick"):

| Feature | Where |
|---|---|
| Setup quiz: coaches, sleep, wake (weekdays and weekends), college/work hours, goals, days a week and priorities | `app/setup/index.tsx` |
| Morning check-in: on a Drained or Low morning, non-priority habits switch to their mini versions | `app/checkin.tsx` |
| Mini logging: "Did the mini version" on the Log screen; 1 cup, keeps the streak, MINI in History | `app/log/[habitId].tsx` |
| Free stickers: search openly licensed images, save them, sticker of the day on Home, check-in and History | `app/stickers.tsx` |
| Mini versions list, priority switch, re-run the quiz, manage stickers | `app/(tabs)/habits.tsx` |

What's new in Phase 3, part 1 ("UX + Money"). **Run `supabase/migrations/3_money.sql` first** (after 2_1.sql and 2_1b.sql):

| Feature | Where |
|---|---|
| Bottom bar like the mockups: Home · Plan · **+** · Money · Stats (icons only). The **+** opens "Log a habit" | `app/(tabs)/_layout.tsx`, `app/log/index.tsx` |
| Toasts after every save, and a dialog before anything is deleted or replaced | `src/components/feedback.tsx` |
| Home redesigned to mockup 1; your initial (top right) opens Habits, History and Settings | `app/(tabs)/index.tsx` |
| Habits: edit in a dialog (mockup 9 "Add a tracker"), move a habit's usual time with − / + right in the list | `app/(tabs)/habits.tsx` |
| Settings, dark like mockup 20: your times, fixed times, mini versions, stickers, edit past logs, export CSV, sign out | `app/settings.tsx` |
| Plan redesigned to mockup 8; History to mockup 10 (fix or delete past logs, reuse a day for tomorrow) | `app/(tabs)/plan.tsx`, `app/(tabs)/history.tsx` |
| Money tracker (mockup 7): left to spend, pace, where it went, savings goal (₹500 saved = 10 cups) | `app/(tabs)/money.tsx` |
| Budgets + subscriptions (mockup 19), with a reminder 2 days before each renewal | `app/budgets.tsx` |
| Stats, "The Ratings" (mockup 6): showed-up %, month calendar, hours per habit, best slot, most skipped | `app/(tabs)/stats.tsx` |

What's new in Phase 3, part 2. **Run `supabase/migrations/3_more.sql` first** (after 3_money.sql):

| Feature | Where |
|---|---|
| The Café (mockup 4): spend cups on your own treats or a Break day pass (150 cups saves one missed day); episode badges at 7 / 30 / 50 / 100 days | `app/cafe.tsx` (tap the cups pill on Home) |
| Your weekly script (mockup 3): the whole week, plus Monica's suggestions from your logs. Nothing changes until you approve | `app/week.tsx` (Plan → This week) |
| Inbox (mockup 12): confirm planned habits with one tap, catch up on yesterday | `app/inbox.tsx` |
| Fit life around it (mockup 14): phone calendar events block time; exam, travel and sick-day modes keep your streak safe | `app/life.tsx` (Plan or Settings) |
| Goals with predictions (mockup 15): weight trend and arrival date, counts, checklists | `app/goals.tsx` |
| Progress gallery + insights (mockup 16): photos of your work, "what your data says" | `app/progress.tsx` |
| Weekly recap and season so far (mockup 17), with a Sunday 7 PM reminder | `app/recap.tsx` |
| Internship prep (mockup 18): problems solved, projects, applications | `app/internship.tsx` |

All of these open from your initial (top right on Home). Goals, Progress and Season are also on Stats.

New to the code? Read **docs/HOW-IT-WORKS.md** (a guided tour) and **docs/GLOSSARY.md** (every term explained).

---

## Step 1 · Set up Supabase (about 5 minutes)

1. Go to supabase.com, sign in, and click **New project**. Pick a name and a database password. Choose the Mumbai region (closest to you).
2. When it's ready, open **SQL Editor** in the left menu → **New query**.
3. Open `supabase/schema.sql` from this folder, copy everything, paste it in, and click **Run**. You should see "Success". This creates the five tables and the security rules.
4. Open **Authentication → Sign In / Providers → Email**. For a personal app it's easiest to turn **Confirm email** off, so you can sign in straight away.
5. Open **Project Settings → API** (in some versions: **API Keys**). Copy:
   - the **Project URL** (looks like `https://abcd1234.supabase.co`)
   - the **anon** / **publishable** key (a long text). It's safe in the app; the security rules protect your data.

## Step 2 · Connect the app

```bash
cp .env.example .env
```

Open `.env` and paste your two values:

```
EXPO_PUBLIC_SUPABASE_URL=https://abcd1234.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=eyJhbGciOi...
```

## Step 3 · Run it

You need Node.js 20 or newer installed on your laptop.

```bash
npm install --legacy-peer-deps
npx expo start
```

- **Quickest look:** install **Expo Go** from the Play Store, then scan the QR code shown in the terminal. Your phone and laptop must be on the same Wi-Fi.
- **Full app with reminder buttons:** notification buttons and background behaviour are most reliable in a real installed app, not in Expo Go. Build an APK you can install:

```bash
npm install -g eas-cli
eas login          # free Expo account
eas build -p android --profile preview
```

When it finishes, open the link on your phone and install the APK. Android will ask you to allow installing from that source.

## Step 4 · First launch

1. Create an account.
2. The setup quiz opens. It adds your starter cast (gym, coding, learning, guitar, drawing, journaling and the rest), then asks six quick questions.
3. When you finish, today's plan is built around your answers and reminders are scheduled.

Release 2.1 needs two more SQL files, run in order after `schema.sql`: `supabase/migrations/2_1.sql`, then `supabase/migrations/2_1b.sql` (paste each into **SQL Editor** and click **Run**).

## Checking the code yourself

```bash
npm run typecheck   # TypeScript checks every file for type mistakes
npm test            # 39 checks: streaks, cups, seasons, planner, check-in, quiz, stickers
```

Both passed before this was packaged, and the Android bundle built successfully with `npx expo export --platform android`.

## Automatic logging, sounds and the splash (Release 3.2)

- Run `supabase/migrations/3_auto.sql` in the SQL Editor (after `2_1b.sql` and `3_more.sql`).
- Health Connect, bank SMS and Gmail receipts only work in the installed APK. Setup steps, including Gmail's one-time Google Cloud setup, are in `docs/AUTO-LOGGING.md`.
- Sounds: `python3 scripts/make-sounds.py` re-makes `assets/sounds/*.wav`. Turn them off in Settings, Sound + feel.

## Not built yet

- Home screen widget (needs the installed APK build)
- GitHub as an automatic source, practice recordings, desktop app
- App icon: waiting for your image

## App icon
The icon images (`assets/icon.png`, `assets/android-icon-foreground.png` and their source `assets/icon.jpg`) are kept out of git on purpose. After a fresh clone, put a square 1024×1024 `assets/icon.png` and a matching `assets/android-icon-foreground.png` in place before building.

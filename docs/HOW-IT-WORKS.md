# How it works: a guided tour

This walks through the app the way data actually moves, from tapping "Log it" to the number on your Home screen. Read it with the code open beside you.

## 1. The folders

```
app/                 screens (Expo Router: each file is one screen)
  _layout.tsx        root: fonts, sign-in check, reminder buttons
  sign-in.tsx
  (tabs)/            the four tabs; the brackets mean "a group", not part of the URL
    _layout.tsx      the bottom tab bar
    index.tsx        Home
    plan.tsx         Day plan
    history.tsx      History
    habits.tsx       Habits + fixed times + wake/sleep
  log/[habitId].tsx  the Log screen; [habitId] makes it a parameter
src/
  lib/               types, time helpers, the Supabase client
  logic/             pure functions: streaks, cups, seasons, the planner, episode titles
  data/              talking to Supabase: api.ts (reads), queue.ts (writes), mappers.ts
  state/AppData.tsx  the shared "brain" every screen reads from
  components/ui.tsx  reusable pieces: Card, Button, StatTile, StickerSlot...
  notifications.ts   reminders and their buttons
  theme.ts           colours, fonts, coaches
supabase/schema.sql  the database: tables + security rules
scripts/test-logic.ts  19 checks for the logic
```

**Why split `logic/` from screens?** Functions in `logic/` take plain data in and give plain data back. They don't touch the phone, the internet or the screen. That makes them easy to test (`npm test` runs them on your laptop in a second) and easy to reuse later on the desktop app.

## 2. Following one log, start to finish

You finish a 30-minute guitar session and tap **Finish & log**.

1. **`app/log/[habitId].tsx` → `finishTimer()`**
   - It calls `stopTimer()`, which returns `{ habitId, startedAt }`.
   - Duration is `Date.now() - startedAt`. The timer never "counts"; it just remembers when it started. That's why it's still right after you close the app: `startedAt` is saved in AsyncStorage (the phone's small key-value store).

2. **`logHabit()` in `src/state/AppData.tsx`**
   - It builds a `LogEntry`. The `id` is made on the phone with `Crypto.randomUUID()`.
   - `cups` comes from `cupsForLog()` in `src/logic/rewards.ts`.
   - `setLogs(prev => [...prev, entry])` adds it to memory **immediately**. React re-draws every screen that uses `logs`, so Home updates before the internet is even involved. This is called an **optimistic update**.

3. **`enqueue()` in `src/data/queue.ts`**
   - The log is appended to the **outbox**, saved in AsyncStorage.
   - `flush()` then tries to send each outbox item to Supabase, in order.
   - If one fails (no signal), it stops and keeps the rest for next time. `refresh()` calls `flush()` whenever the app comes back to the front.

4. **Supabase**
   - `upsert(..., { onConflict: 'id', ignoreDuplicates: true })` means "insert, unless this id already exists".
   - If the phone sends the same log twice (for example, the connection dropped after Supabase saved it but before the phone heard back), you still get exactly one row. That's why the id is made on the phone.
   - Row Level Security (`schema.sql`, section 6) checks `user_id = auth.uid()`, so the database itself refuses anyone else's rows.

5. **Back on Home (`app/(tabs)/index.tsx`)**
   - `useMemo` recalculates today's logs, cups and minutes because `logs` changed.
   - `currentStreak()` and `seasonInfo()` turn them into the big numbers.

**Only the outbox lives on the phone.** Once an item reaches Supabase it's deleted from the outbox. Everything else is loaded fresh from Supabase (the last 120 days of logs, set by `HISTORY_DAYS` in `api.ts`).

## 3. How the day plan is built (`src/logic/planner.ts`)

`buildDayPlan(habits, profile, blocks, day)`:

1. **Which habits today?** `spreadDays(daysPerWeek)` spreads them over the week: 3 days → Mon, Wed, Fri. `habitsForDay` keeps only today's.
2. **What's busy?** `busySpans` lists:
   - before waking (`0` → wake time)
   - after sleeping (sleep time → `1440`, the number of minutes in a day)
   - every fixed block whose weekdays include today
3. **Place habits.** Ones with a preferred time go first. For each habit it tries start times in 5-minute steps from the preferred time. A start time is accepted when `isFree()` says the slot doesn't overlap busy time or another habit, plus a 10-minute gap.
4. **Report what didn't fit**, rather than silently dropping it.

Times are stored as **minutes after midnight** (7:30 AM = 450). Numbers are much easier to compare and add than "07:30" strings. `formatMinutes()` turns them back into text only for display.

## 4. Why plans are versioned

When you press **Save** on the Plan screen, `saveTodayPlan()` doesn't update the old row. It inserts a new one with `version = previous + 1`. The database even forbids updating plans: there's only a "read" rule and an "add" rule, and no "change" or "delete" rule. So:

- **History** can show every version: built automatically at 7:02, then edited by you at 6:10.
- Nothing you did on a past day can be overwritten by accident.
- `unique (user_id, plan_date, version)` stops the same version being saved twice. If the outbox retries, the database answers with error `23505` ("already exists"), and `queue.ts` treats that as done.

## 5. How the reminder buttons work (`src/notifications.ts`)

1. `setupNotifications()` registers a **category** named `habit-reminder` with three buttons. Each button has an `identifier`: `done`, `timer` or `snooze`.
2. `scheduleTodayReminders()` cancels old plan reminders and schedules one for each future item in today's plan. Each reminder carries `{ habitId }` in its `data`.
3. When you press a button, Expo gives the app a "response" with the `actionIdentifier`. `handleReminderResponse()` then:
   - **done:** logs it
   - **snooze:** schedules the same reminder 15 minutes later
   - **timer:** opens the Log screen in timer mode
4. `app/_layout.tsx` also checks `getLastNotificationResponseAsync()` on start-up, so a button pressed while the app was fully closed is still handled when it opens.

## 6. Patterns worth recognising

| Pattern | Example | Why |
|---|---|---|
| Context + custom hook | `AppDataProvider` / `useApp()` | One source of truth; any screen can read or act without passing props down many levels |
| Optimistic update | `setLogs(prev => [...prev, entry])` before sending | The app feels instant even on slow networks |
| Outbox queue | `queue.ts` | Offline support with almost nothing stored on the phone |
| Idempotent writes | phone-made ids + upsert; unique versions | Retries can never create duplicates |
| Mappers | `toHabit` / `fromHabit` | Database uses `snake_case`, TypeScript uses `camelCase`; converted in one place |
| Pure logic + tests | `logic/*.ts` + `npm test` | The trickiest rules are proven correct without a phone |
| Union types | `type LogType = 'tap' \| 'amount' \| 'timer'` | TypeScript refuses any other value, catching typos before you run anything |

## 7. Release 2.1: following one morning check-in, start to finish

1. **Home shows the card.** `app/(tabs)/index.tsx` checks three things: it's before noon (`nowMinutes() < 720`), today has a plan, and `checkin` from `useApp()` is still `null`. All true, so the yellow "Morning check-in" card appears. Tapping it opens `app/checkin.tsx`.
2. **You tap "Low".** The screen calls `applyEnergy(planned, habitsById, 'low')` from `src/logic/energy.ts`. That is a pure function: it returns a NEW list where every habit that has a mini version and is not a priority gets `mini: true` and a 10-minute slot. Your original plan is untouched, so "Keep full plan" can still use it.
3. **The list redraws.** Each row shows MINI or FULL, and why ("kept full: it's a priority").
4. **You tap "Use this plan".** `saveCheckin('low', true)` in `src/state/AppData.tsx`:
   - sets `checkin` right away (optimistic), so the Home card disappears;
   - puts `{ kind: 'checkin', day, energy, useMini }` in the outbox (`src/data/queue.ts`), which sends it as an **upsert** on `(user_id, day)`. A retry rewrites the same row, never a second one.
   The plan itself is **not** changed. "Keep full plan" saves `useMini: false`.
5. **Home and Log work out the MINI tags.** `AppData` has `todayItems = effectiveItems(todayPlan.items, habitsById, checkin)` (in `src/logic/energy.ts`). It runs `applyEnergy()` again from the saved check-in every time, so the tags come back after closing the app and look the same on every device. Items with `mini: true` show a MINI tag and the mini text. On the Log screen the "Did the mini version" card turns yellow and becomes the orange button.
6. **Logging the mini.** `logHabit({ habitId, mini: true })` stores `isMini: true`, and `cupsForLog({ ..., mini: true })` returns exactly 1. Streaks just look for "a log on that day", so a mini log keeps the streak alive.

### Other 2.1 pieces, briefly

- **Setup quiz** (`app/setup/index.tsx`): answers are collected in one `QuizAnswers` object. `quizProblems()` catches impossible answers, and `quizToSetup()` (pure, in `src/logic/setup.ts`) turns them into a profile, one college/work block and updated habits. `finishSetup()` saves them and builds a fresh plan. While `profile.onboarded` is false, `app/_layout.tsx` sends you to the quiz.
- **Weekend wake time**: `wakeFor(profile, day)` in `src/logic/planner.ts` returns the weekend time on Saturday and Sunday. The planner never plans before it.
- **Stickers**: `app/stickers.tsx` searches **Openverse** (a free search engine for openly licensed images). Searches naming the show, its characters or cast are refused before anything is fetched (`isBlockedQuery`). Saving downloads the image, shrinks it to at most 1080 px wide (`expo-image-manipulator`), uploads it to your private folder in the `stickers` Storage bucket and adds a `stickers` row with the creator and licence. The bucket is private, so the app shows images through **signed links** that last a day. `stickerForDay()` picks the same sticker for the same day by turning the day key into a number (a hash). Stickers tagged with the season you were in that day get first pick.


## 8. Phase 3: following one expense, start to finish

1. You tap **+ Expense** on the Money tab (`app/(tabs)/money.tsx`). That opens `TxnSheet`, a dialog from `src/components/money.tsx`. Dialogs are built on `Sheet` in `src/components/feedback.tsx`.
2. You type 420, pick Food and press **Add expense**. `saveTxn()` in `src/state/Money.tsx` runs:
   - it makes an id on the phone (`Crypto.randomUUID()`),
   - puts the expense into the list on screen straight away (optimistic),
   - and adds `{ kind: 'upsert', table: 'transactions', row, onConflict: 'id' }` to the outbox (`src/data/queue.ts`).
3. The outbox sends it to Supabase. Sending twice is safe: the same id just rewrites the same row.
4. A **toast** slides up: "Added: −₹420 · Food". `toast()` comes from `useFeedback()`; the provider lives once at the root (`app/_layout.tsx`) so it draws above every screen.
5. The Money tab re-draws from pure functions in `src/logic/money.ts`: `monthTotals` (spent per category), `paceCheck` (spent share vs month gone), `budgetRows`, `rachelMoneyLine`. They're all tested in `scripts/test-logic.ts`.

### Dialogs and toasts, the rules
- **Toast** after anything saved, moved or deleted. It says what happened ("Reading updated · plan refreshed").
- **Dialog first** (`confirm({...})`) before anything you can't take back: deleting a log, a habit, a sticker, a fixed time, a subscription; rebuilding a plan you edited by hand; signing out.
- **Sheet** (bottom dialog) for short forms: edit a habit, add a fixed time, add an expense.

### Other Phase 3 pieces, briefly
- `src/logic/stats.ts`: showed-up %, month calendar shades, hours per habit, best 2-hour slot, most skipped. The Stats tab reads saved plans with `fetchRecentPlans` (read only).
- `src/logic/history.ts`: "Done · 50 of 65 min", "Moved 45 min later", "Skipped" for each planned habit of a past day.
- `src/logic/home.ts`: the Monday–Sunday strip and the weight journey tile.
- `scheduleRenewalReminders` in `src/notifications.ts`: one reminder at 10 AM, 2 days before each renewal.
- `src/data/export.ts`: Settings → Export my data writes one CSV and opens Android's share sheet.
- `replanToday()` / `savePlanFor()` in `src/state/AppData.tsx`: rebuild today after a habit or time changes; History's "Reuse for tomorrow".


## 9. Phase 3 part 2: café, a plan that adapts, progress

### Buying a Break day pass, start to finish
1. Tap the cups pill on Home. It opens `app/cafe.tsx`. The number is your **balance**: every cup ever earned (`cup_totals`, a database view over all your logs, plus 10 cups per ₹500 saved) minus every purchase.
2. The pass card says which day it would save. `breakPassDay()` in `src/logic/cafe.ts` looks back up to 7 days for the latest day with no log that isn't already saved.
3. You tap it, a dialog asks first, then `buyBreakPass()` in `src/state/Extras.tsx`:
   - adds a `purchases` row (150 cups, kind 'pass') through the outbox,
   - adds a `streak_freezes` row for that day (its primary key `(user_id, day)` makes "one pass per day" a database rule).
4. `savedDays()` joins pass days and mode days into one set. Extras hands it to AppData (`setSavedDays`), and `currentStreak(logs, habitId, today, saved)` treats those days as showed-up. Your streak now runs through the missed day.

### How the plan adapts
- `suggestChanges()` (`src/logic/adapt.ts`) reads the last 14 days of logs per habit. It needs at least 3 logs. It suggests: the time you really start (median, rounded to 15 min) if 30+ min away from the planned one; the real length if 10+ min longer; one more day a week if you beat the plan two weeks running.
- `app/week.tsx` shows them as Monica's note. **Nothing changes until you tap Approve.** Approving saves the habits, then rebuilds today (asking first if you moved things by hand).
- Calendar events (`calendarEvents()` in `src/data/extras.ts`, read only) and modes become `DayExtras`, which `buildDayPlan()` takes as a 5th argument: events are busy time, `sick` plans nothing, `exam` keeps priority habits only, `travel` runs everything as its mini version.
- AppData waits for these extras before writing the first plan of the day, so that plan already avoids your events.

### The outbox got smarter
Before: the first write that failed stopped everything behind it. Now `send()` returns `sent`, `offline` or `rejected`. Offline still stops (try again later). Rejected (the server answered "no", e.g. a table you haven't created yet) keeps that one write for later and carries on, so your logs never get stuck behind it.

### Other pieces
- `src/logic/recap.ts`: weekly and season numbers, highlights ("E31: 30th Guitar day"), MVP and comeback.
- `src/logic/insights.ts`: weight trend line (least squares), predicted arrival day, "three months early"; insights like "You do coding 30% longer on days you do gym".
- `src/logic/internship.ts`: problems per difficulty and this week, applications per stage.
- `scheduleWeeklyRecap()` in `src/notifications.ts`: Sunday 7 PM, opens `/recap`.

## 10. Release 3.2: logging by itself, and making it feel good

### Automatic logging, following one bank SMS

1. You pay ₹420 at a café with UPI. Your bank texts you: "Rs.420.00 debited from A/c XX1234 to VPA zomato@… ".
2. Next time you open Show Up, `src/state/Auto.tsx` (the `AutoProvider`) runs a sync. It runs at most once every 10 minutes on its own, or when you tap **Check now**.
3. `readSms()` in `src/data/auto.ts` asks our own small Android module (`modules/sms-inbox`, written in Kotlin) for the last 7 days of messages. It keeps only senders that look like banks (`looksLikeBankSender`).
4. `parseBankSms()` in `src/logic/auto.ts` is a pure function. It finds the amount, whether money went out or came in, and the shop name ("Zomato"). It guesses a category ("Food"). OTPs, "due" reminders and failed payments are ignored.
5. Is it a payment you already typed in by hand, or one a Gmail receipt already added? `isSamePayment` (same amount within two days) says so, and the SMS copy is skipped.
6. **Claiming.** Before adding anything, the app writes a row to the `auto_seen` table: (you, `sms`, the message id). The table's primary key means a message can only be claimed once, ever. Even two syncs at the same moment can't both add it. `claim()` returns only the ids this sync won.
7. The expense is saved through the normal `saveTxn`, so it goes through the outbox like everything else, with `source: 'sms'`.
8. The Inbox lists it under **Added automatically**. **Undo** deletes the expense and marks the `auto_seen` row `undone`, so the next sync never brings it back.

Health Connect works the same way, but makes logs instead of expenses. A workout of 52 minutes becomes a Gym log of 52 minutes. Yesterday's 8,420 steps become a Walk log. You pick which habit each kind goes to on the **Log it for me** page. If you already logged that habit by hand that day, the health copy is skipped.

Gmail reads only each receipt email's sender, subject and Gmail's short preview (`format=metadata`), never the full email. The Google sign-in token stays on the phone.

**What leaves the phone:** only the rows that get logged (amount, shop and category, or habit and minutes) and the `auto_seen` row (the message id and a short label like "−₹420 · Zomato"). Message text, emails and health details never do.

**Why only in the installed app:** Expo Go can't load new native code. Health Connect, the SMS reader and Google sign-in are all native, so `src/data/auto.ts` loads them with `require()` inside a function and checks `isRunningInExpoGo()` first. In Expo Go the page says "needs the installed app" instead of crashing.

### Sounds, vibration, confetti

- `scripts/make-sounds.py` makes the five sounds from pure maths (sine waves with a fade), so they're ours. Run it again to change them.
- `src/lib/effects.ts` plays them (expo-audio, mixed with your music, silent when the phone is on silent) and does the vibrations (expo-haptics).
- `celebrate(kind)` in `feedback.tsx` is what screens call. `done` = ding + buzz + a small confetti burst. `cheer` = chime + confetti. `coin` = coin sound + a small burst. `streak` = whoosh + big confetti. `pop` = a tiny click.
- `logCelebration()` in `src/logic/celebrate.ts` decides which one a new log gets. A streak milestone (3, 7, 14, 21, 30… days) gets `streak`. A new badge, or finishing everything planned today, gets `cheer`. Anything else gets `done`. Automatic logs pass `quiet: true` and stay silent.
- The Settings switch **Sounds** saves `profiles.sounds`. `setSoundsOn()` is called at start-up and whenever it changes.

### Motion

- `PressableScale` (in `ui.tsx`): every `Button` squishes to 96% while pressed and gives a light tap of vibration.
- `src/components/motion.tsx`: `PopIn` (done ticks, badges), `FadeUp`, `GrowBar` (Stats, Money and Goals bars fill from zero) and `CountUp` (the cup balance counts up).
- `src/components/flame.tsx`: the Home streak flame sways and flickers. It's a grey ember at 0, orange from day 1, gets a yellow core at 7 and sparks at 14.
- `src/components/intro.tsx`: the phone's splash shows the mug mark on cream. The intro starts with the same picture in the same place, then the flame flickers up, the mug bounces and the title slides in. Tap to skip.

### UX changes

- Home: tapping + on a tap-type habit logs it right there, with **Undo** in the toast. Hold it for the full log screen.
- Toasts can carry an **Undo** button (`toast(msg, { undo })`), and stay up longer when they do.
- Deleting an expense no longer asks "are you sure?". It deletes, and the toast offers Undo.

### Page-by-page polish (also 3.2)

- **Tab bar:** a light tick when you switch tabs; the orange + squishes when pressed.
- **Home:** the coach line now names whoever is speaking (Monica before your first log, then the next habit's coach, Chandler when the day is done). Before, it always said "Chandler" even on Monica's line. The season bar fills in. When nothing is planned, a card offers "Plan my day". The cups pill is easier to hit.
- **Plan:** done habits are ticked and faded, MINI habits are tagged, and an orange **NOW** line shows where you are in the day. Moving a habit gives a tick of vibration. Undo is greyed out when there is nothing to undo.
- **Log:** the timer ring fills up as you go and turns green at your goal, with a chime when you pass it. Amount habits get quick-pick chips (half, the goal, 1.5×, 2×) for any unit, not only minutes and reps. The close button is a drawn icon instead of a text "✕".
- **Stats:** the month calendar has M–S labels, today is outlined in orange, and a less–more legend explains the shades. A deleted habit no longer crashes the hours chart.
- **Money:** "Latest" shows this month's newest 6. "Show all" lists every entry, grouped by month. Entries added from SMS or Gmail say so. Income amounts are green.
- **Café:** treat cards squish when pressed.
- **Check-in, Habits:** a tick of vibration when you pick an energy level or nudge a time.
- **Setup quiz:** confetti when you finish it. **Weekly recap:** confetti when you showed up 5 or more days.
- **Sign in:** the mug mark at the top, a Show/Hide button for the password, and a hint when it's under 6 characters.
- **Touch targets:** a handful of small links and buttons (goal "No date", checklist rows, "Undo" in Internship, budget chips, Plan's time pills, Habits' − / +) are now at least 44 px tall.

## 11. Release 3.3: making it solid and easier to use

A polish release: no new features, but fewer ways to lose data and fewer taps.

### Habits and fixed times now go through the outbox

Before, saving a habit or a fixed time (College, Work) went straight to Supabase, so it failed with no internet. Now they work like logs:

`habits.tsx` → `saveHabits([...])` in `AppData.tsx` → the new id is made on the phone (`Crypto.randomUUID()`) → `habits` state updates at once → `enqueue({ kind: 'upsert', table: 'habits', row, onConflict: 'id' })` → the outbox sends it when online.

Same for `archiveHabit`, `saveBlock` and `deleteBlock`. `saveBlock`/`deleteBlock` return the new list of fixed times, which goes straight into `replanToday(undefined, undefined, nextBlocks)`: React state only changes on the next render, so passing the list avoids planning with the old one. Archiving sends the whole row with `archived: true`, because an upsert must also be a valid new row. The setup quiz still saves online (it runs once).

### Errors in plain words

`friendlyError(e, fallback)` in `src/lib/net.ts` turns any error into one sentence: offline, "the database needs an update" (a migration not run yet), "your sign-in expired", "a value is out of range", or your fallback. Toasts no longer show raw database text.

### Sheets don't lose what you typed

`<Sheet dirty={...}>` asks "Discard changes?" before closing over unsaved edits, whether you tap the backdrop, the ✕, Android back, or swipe down. Each form works out `dirty` with `useEdited(value, open)` (in `feedback.tsx`): it remembers the form as it was when the sheet opened and compares. Saving closes the sheet directly, so there's no question after a save.

Swiping the grabber or title down now closes a sheet. That's a `PanResponder`: it reports how far (`dy`) and how fast (`vy`) the finger moved. Past 110 px or a fast flick, the sheet closes. Otherwise it springs back.

### The tab bar and things that float above it

`src/logic/layout.ts` works out where the floating tab bar sits from the height of the phone's own bottom bar (`useSafeAreaInsets().bottom`). `useTabBar()` and `<TabSpacer />` in `screen.tsx` use it, so Plan's move panel, the toast and the empty space at the end of each tab screen line up on every phone. Before, Plan's panel used a fixed 94 px and covered the tab bar on phones with 3-button navigation.

The tab bar now has small labels. History lights up Plan and Habits lights up Home, so you always see where you are. While a timer runs, a mint bar above the tab bar (`TimerBar`) shows the habit, the time ticking, and Finish.

### Home, lineup first

Order: date, cups and menu → episode title and sticker → **Needs you** → **Today's lineup** → streak card → four tiles. `homeNotices()` in `src/logic/home.ts` lists what needs you, most urgent first (check-in, inbox, recap, mode). Home shows the first one, and "+N more for today" opens the rest. While the first load runs, grey shapes stand in for the cards instead of zeros. Hold a habit's name in the lineup for a menu: Log with details, Start a timer, Move on my Plan, Skip today. Skip saves a new plan version without that habit, with Undo.

### The phone's own pickers and menu (`@expo/ui`)

`@expo/ui` draws real Android controls (Jetpack Compose, Material style). We use it only where the phone's own control is better than ours:
- **Time and date**: tap the underlined time in any `TimeStepper` (or the date in a `DayStepper`) and the Material clock or calendar opens (`src/components/pickers.tsx`). −15 / +15 stay for small nudges.
- **The lineup menu** on Home (`MenuView`).

It's a native package, so it needs a new APK (`eas build -p android --profile preview`). Expo Go can't show it.

### Smaller things

- Plan: the 6-dot handle (which suggested dragging) is now an up/down arrow, and the always-on "Tap any habit to move it" bar became one line of text.
- The Log screen and the setup quiz move up above the keyboard (`KeyboardAvoidingView`).
- Colours that were typed into screens are now named in `theme.ts`: `onPastel` (dark text on each pastel), `strong` (chart colours), `colors.border`, `colors.danger`.
- `app.json` says `"userInterfaceStyle": "light"`: the app has one light design, so a phone in dark mode no longer tints built-in parts.
- Text follows the phone's text size, up to 1.4× for body text and 1.2× for titles, so very large settings don't cut text off inside buttons.
- With "Remove animations" on in the phone's accessibility settings, confetti, the intro and the flame's flicker are skipped (`prefersReducedMotion()` in `effects.ts`).

## 12. Updates without reinstalling (EAS Update)

The app on your phone has two layers:
- **The native app (the APK):** Android code, permissions, native libraries. Changing these still needs a new build and install.
- **The JavaScript bundle:** every screen and rule you write in `app/` and `src/`. This can now be replaced over the internet.

How it flows:
1. You change JavaScript, then bundle it **on this Mac** (so `.env` is baked in) and publish that bundle:
   ```
   npx expo export --platform android --output-dir dist
   npx eas-cli update --channel preview --environment preview --platform android --skip-bundler --input-dir dist --message "what changed"
   ```
   Don't let `eas update` bundle by itself: with `--environment preview` it takes settings from EAS's servers instead of `.env`, and there are none there, so the update had no Supabase address ("Supabase details not found"). That happened once on 19 Dec 2026. Check before publishing: `grep -a -o "[a-z0-9]*\.supabase\.co" dist/_expo/static/js/android/*.hbc` must show your project's address.
   Don't edit the `update` script line in `package.json` either: scripts are part of the fingerprint, so changing them stops updates reaching the installed build until the next build.
2. EAS stores the bundle on Expo's servers under the **preview** channel. Builds from the `preview` profile in `eas.json` listen to that channel.
3. When the app opens (`checkAutomatically: ON_LOAD` in `app.json`), it asks for a newer bundle, downloads it, and uses it the **next** time it starts. Settings → App → tap the version row to fetch and restart right away.

**Runtime version** (`runtimeVersion.policy: "fingerprint"`): a fingerprint of the native layer. An update only goes to builds with the same fingerprint, so an update that needs new native code can never land on an old APK and crash it. If you add a native package (`npx expo install` of something with Android code), make a new build instead.

Settings → App shows the version and build number (`version` and `versionCode` from `app.json`, read with `expo-application`) and which update is running (`expo-updates`).

Gmail now also reads bank transaction alert emails with the SMS rules (`parseEmail` in `src/logic/auto.ts`).

## 13. Steps on Home, workouts straight away, Stats on one page

- **Steps today (Home):** `readStepsToday()` in `src/data/auto.ts` asks Health Connect for today's total (midnight → now). `AutoProvider` keeps it in `stepsToday` and refreshes it every time the app comes to the front; pull-to-refresh or a tap on the card refreshes it too. The goal is the steps habit's goal, or 8,000 (`stepsSummary`). The steps *habit* is still logged with the full day's total the next morning.
- **Workouts → Gym:** Health Connect is now read every time you come back to the app (at most once a minute), not every 10 minutes (`syncDue`). A workout saved in another app (10+ minutes long) is logged under your workout habit, unless you already logged that habit that day. The other app has to save workouts to Health Connect: check Health Connect → App permissions → that app → Exercise is allowed to write.
- **Stats on one page:** one Week / Month / Season switch drives every section. New sections use `src/logic/overview.ts`: `goalSummary` (bar + one line per goal; weight goals predict a date), `stepsByDay` + `stepsStats` (Health Connect's daily totals for the last 30 days, older days from the steps habit's logs), `habitSessions`, `sleepAverage`, `weightChange`, `moneyInPeriod`.

## 14. Each habit's progress page

`app/habit/[habitId].tsx`, opened from the chart button on a row in Habits, or "See progress" in the Home lineup's long-press menu. The numbers come from `src/logic/habitStats.ts`:
- `habitMeasure`: what the habit counts in. Timed habits or "min" habits → hours; amount habits (steps, kg) → their unit; tap habits → times done.
- `habitTotals`: total, sessions, average per session, days a week over the last 4 weeks vs the habit's target.
- `dailySeries` (14 or 30 days) and `weeklySeries` (12 weeks, Monday to Sunday) feed the bar charts; tap a bar to see its value.
- `weekdayCounts` and `timeOfDay` (morning, afternoon, evening, night) show when you usually do it.
- `plannedDone`: on days it was on your saved plan, how often you did it.

## 15. Pay later apps: LazyPay, Snapmint, Slice

**What it does:** reads SMS from LazyPay, Snapmint and Slice (and bank SMS about paying them). On the Money tab, the **Pay later** card shows each app's status: *Using* (credit used, no bill yet), *Due*, *Overdue* or *Paid*. Tap the card for the **Pay later** page (`app/credit.tsx`): "Did I pay?", then the analysis (average a month, purchases, average purchase, paid back, each month, by app, where you use it).

**The counting rule:** a purchase on credit counts as **spent on the day you buy**. It becomes an expense straight away (note "Swiggy · LazyPay"), so budgets show what you actually bought. The repayment next month only marks the bill as paid and is never counted as spending again. Without this rule the same ₹420 would count twice: once when you bought, once when you repaid.

**Following one LazyPay purchase, start to finish:**
1. The SMS "Rs.420 spent at SWIGGY using your LazyPay account" arrives.
2. `readSms()` in `src/data/auto.ts` reads the inbox. For credit it reads from `CREDIT_START_DAY` (20 Dec 2026, the day you asked it to start from), at most 60 days back.
3. `classifySms()` in `src/logic/credit.ts` decides what the message is:
   - the sender id (`JM-LZYPAY`) says it's LazyPay (`creditProviderOf`)
   - OTPs, offers and "limit increased" are skipped
   - "received your payment / repayment": **repaid**
   - "bill of / is due on / EMI of": **bill**, with the due date from `parseDueDate` ("5th Jan", "05-Jan-2027", "05/01/27")
   - "spent / paid / order": **spend**, plus an expense
   - a *bank* SMS that names the app ("debited … to LAZYPAY") is a **repaid**, not an expense
   - Slice is also a bank: only its card / pay later messages count as credit. A Slice savings-account payment stays a normal expense.
4. `AutoProvider` calls `saveCredits()` (in `src/state/Money.tsx`). That skips messages already saved (same `extId`, e.g. `sms:123`) and sends the rest through the outbox to the `credit_events` table. The table's `unique (user_id, ext_id)` means a message can never be saved twice.
5. The expense part goes through the usual path (claimed in `auto_seen`, Undo in the Inbox).

**Did I pay?** (`creditSummary`) For each app: take the latest bill. Repayments from that bill's first reminder onwards are added up. Paid in full means *Paid*; past the due day means *Overdue*; otherwise *Due*. The same bill reminder sent three times, or one repayment seen in both a bank SMS and the app's SMS (same amount within 2 days), counts once. If a repayment never sent an SMS, "I paid it" on the Pay later page adds one by hand.

**Gmail:** a bank alert email about paying one of these apps is saved as a repayment, not an expense. Purchases come from SMS only, so an email copy never counts a purchase twice.

**Not sure yet:** the patterns were written from the usual shapes of these messages, not from your real ones. If one is missed or misread, copy the SMS (amounts can be changed) into a new test in `scripts/test-logic.ts`, then widen the pattern in `src/logic/credit.ts`.

Migration: run `supabase/migrations/3_credit.sql` once. Until then Money still loads; the card just stays empty, and credit writes wait in the outbox.

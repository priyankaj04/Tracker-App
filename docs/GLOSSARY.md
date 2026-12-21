# Glossary

**AsyncStorage**: a small key-value store on the phone (like a tiny notebook). Used for the outbox, the running timer and staying signed in.

**anon key / publishable key**: the public key that lets the app talk to Supabase. Safe to ship in the app, because Row Level Security decides what each user can see.

**Component**: a function that returns what to draw, e.g. `function Card() { return <View>…</View> }`.

**Context (React)**: a way to share data with every screen without passing it through each level. `AppDataProvider` provides; `useApp()` reads.

**`EXPO_PUBLIC_…` variables**: settings from `.env` that are built into the app. Anything named this way is visible inside the app, so never put secrets there (the anon key is fine).

**Expo**: a toolkit around React Native that handles building, fonts, notifications and more.

**Expo Go**: an app from the Play Store that runs your project instantly by scanning a QR code. Great for trying screens; some features (like notification buttons) are more reliable in a real build.

**Expo Router**: navigation based on files. `app/plan.tsx` becomes the "plan" screen; `[habitId]` in a file name is a parameter.

**EAS Build**: Expo's cloud service that turns your project into an installable APK.

**Idempotent**: doing it twice has the same effect as doing it once. The outbox relies on this.

**JSONB**: a Postgres column type that stores JSON. Used for a plan's list of items.

**Optimistic update**: showing a change on screen before the server confirms it.

**Outbox / queue**: the list of writes waiting to be sent to Supabase.

**Props**: inputs to a component, e.g. `<Button title="Save" />` passes `title`.

**Pure function**: gives the same output for the same input and changes nothing outside itself. Everything in `src/logic/`.

**RLS (Row Level Security)**: database rules that filter rows per user. `user_id = auth.uid()` means "only rows that belong to whoever is signed in".

**`satisfies`** (TypeScript): checks a value matches a type without changing the value's own type.

**State (`useState`)**: data a component remembers between draws. Changing it makes React redraw.

**`useEffect`**: run code after drawing, e.g. load data, start a 1-second ticker. Its return function cleans up (stops the ticker).

**`useMemo`**: remember a calculated value and recompute only when its inputs change.

**`useCallback`**: the same idea as `useMemo`, but for functions, so they keep the same identity between draws.

**Union type**: `'tap' | 'amount' | 'timer'`, a value that must be one of these exactly.

**Upsert**: insert a row, or update or ignore it if it already exists.

**UUID**: a random 36-character id that's practically guaranteed unique, so the phone can create ids without asking the server.

## Added in Release 2.1

**Check-in**: your one-tap energy answer each morning (Drained, Low, Okay, Great), stored once per day in the `checkins` table.

**Mini version**: the smallest version of a habit that still counts ("15 push-ups"). A mini log earns 1 cup and keeps the streak.

**Priority habit**: a habit marked with the star. It never switches to its mini version on a low-energy day.

**Onboarded**: `true` once the setup quiz has been finished. While it is `false`, the app opens the quiz.

**Pure function**: a function whose result depends only on its inputs, and that changes nothing outside itself. `applyEnergy`, `quizToSetup` and `stickerForDay` are pure, which is why they can be tested without a phone.

**Hash**: a recipe that turns text into a number, always the same number for the same text. Used to pick the same sticker all day.

**Openverse**: a free search engine for openly licensed images and audio. The app uses it to find stickers.

**CC0 / Public domain / CC BY**: open licences. CC0 and public domain images can be used for anything. CC BY images can too, as long as the creator is credited, which the app does.

**Supabase Storage / bucket**: file storage next to your database. A bucket is a folder for one kind of file. The `stickers` bucket is private.

**Signed link (signed URL)**: a web address to a private file that only works for a limited time.

**`useRef`**: a box that keeps a value between draws without causing a redraw. Used to make sure the starter habits are added only once.

**Fragment (`<>…</>`)**: groups several elements without adding an extra box on screen.


## Phase 3 terms

**Toast**: a small message that slides up for two seconds after something is saved, then fades. It never needs a tap.

**Dialog / confirm**: a box that asks before doing something you can't undo, with Cancel and a confirm button. `confirm()` returns a *Promise* that becomes `true` or `false` when you tap.

**Sheet (bottom sheet)**: a dialog that slides up from the bottom, used for short forms.

**Provider**: a component placed high in the app so every screen below can use what it offers. `FeedbackProvider` offers `toast` and `confirm`; `MoneyProvider` offers the money lists.

**Upsert**: insert a row, or update it if one with the same key already exists. It's why outbox retries never create duplicates.

**Pace**: how much of your budget is spent compared with how much of the month has gone. 54% spent on day 16 of 31 is "on pace".

**Renewal**: the next date a subscription charges you. `nextRenewal` rolls a monthly date forward until it's today or later.

**CSV**: "comma-separated values", a plain text table any spreadsheet app can open.

**Custom tab bar**: our own bottom bar (`MockupTabBar`) instead of the default, so it can look exactly like the mockups, with the big + in the middle.

**`numeric(12, 2)`**: a Postgres number with up to 12 digits, 2 after the dot. Exact for money (no rounding surprises). It arrives in the app as text, so the mappers use `Number()`.


## Phase 3 part 2 terms

**Balance (cups)**: cups earned minus cups spent in the Café.

**Break day pass**: 150 cups. Saves one missed day in the last week, so your streak runs through it.

**Saved day**: a day that counts as showed up without a log: a Break day pass or a mode day.

**Mode**: Exam, Travel or Sick day, for a range of dates. Changes what gets planned and keeps your streak safe.

**Database view**: a saved query that looks like a table. `cup_totals` adds up all your cups. `security_invoker = true` makes it run as you, so you only ever see your own rows.

**Median**: the middle value when sorted. Used for "when you usually start", because one odd late night doesn't drag it around the way an average would.

**Trend line (least squares)**: the straight line that best fits your weigh-ins. Its slope is kg per day, which gives the predicted arrival date.

**`Promise.allSettled`**: waits for several requests and reports each one's success or failure separately, so one missing table doesn't hide everything else.

**Rejected vs offline (outbox)**: offline = the request never reached the server, so wait and retry everything. Rejected = the server said no, so keep that one write and move on.

**Legacy API**: an older set of functions a library still ships. Show Up reads the calendar with `expo-calendar/legacy` because it works in Expo Go.

**Native module**: code written for Android itself (Kotlin), callable from TypeScript. `modules/sms-inbox` is one; Expo links it into the app at build time.

**`require()` inside a function (lazy require)**: loads a library only when that line runs, not when the file loads. Used for native-only libraries so Expo Go doesn't crash on import.

**Claim (auto_seen)**: writing "I've got this one" to a table whose primary key makes a second claim impossible. With `ignoreDuplicates`, a claim that already exists is skipped quietly, and `.select()` returns only what this call inserted.

**Health Connect**: Android's shared store for fitness data. Apps like Google Fit, Samsung Health and watch apps write to it. Show Up only reads.

**OAuth scope**: the exact permission an app asks Google for. `gmail.readonly` = read mail, never send or delete.

**Haptics**: small vibrations that make a tap feel physical.

**Animated.Value / useNativeDriver**: a number React Native animates for you. With `useNativeDriver: true` the animation runs on the phone's UI thread, so it stays smooth even while JavaScript is busy. Only transforms and opacity can use it. Widths can't, so `GrowBar` runs in JavaScript.

**Interpolate**: maps an animated number onto something else. For example, 0 to 1 becomes `-4deg` to `4deg` for the flame's sway.

**Splash screen**: the picture Android shows while the app starts, before any of our code runs. Configured in `app.json` (`expo-splash-screen` plugin), so changing it needs a new build.

**`@expo/ui`**: Expo's package of real native controls (Jetpack Compose on Android). We use its time/date picker and menu. It's native code, so it needs a new APK.

**Material (Material 3)**: Google's design system for Android. Native pickers and menus look like the rest of the phone, not like our pastel cards.

**PanResponder**: React Native's way to follow a finger. It reports `dy` (how far down) and `vy` (how fast), which the sheet uses for swipe-to-close.

**Safe-area inset**: the space the phone's own bars take (status bar at the top, gesture or 3-button bar at the bottom). `useSafeAreaInsets().bottom` is the bottom one.

**Skeleton (loading placeholder)**: grey shapes where cards will appear, shown during the first load so the screen doesn't flash zeros.

**Dirty (form)**: a form with changes that aren't saved yet. `useEdited()` works it out; `<Sheet dirty>` asks before throwing them away.

**`maxFontSizeMultiplier`**: how far text may grow with the phone's text-size setting (1.4 = up to 40% bigger).

**Render prop / function as children**: passing a function where children usually go, so the parent can hand values to what it draws. (We tried one for the lineup menu, then made the row its own component instead.)

**Reduce motion**: an accessibility setting ("Remove animations"). Apps should skip decorative movement when it's on.

**EAS Update / OTA update**: "over the air". Sending new JavaScript to an installed app over the internet, with no reinstall. Native changes still need a build.

**Channel**: the name a build listens on for updates (ours: `preview`). `npm run update` publishes to it.

**Runtime version / fingerprint**: a label for the native layer of a build. Updates only reach builds whose label matches, so they can't break an older APK.

**Aggregate (Health Connect)**: asking Health Connect for a total over a time range (e.g. steps from midnight to now) instead of reading every record. It adds up all apps and watches without counting the same step twice.

**Pay later / BNPL**: "buy now, pay later". Apps like LazyPay, Snapmint and Slice pay the shop for you; you pay them back later (a bill each month, or EMIs).

**EMI**: "equated monthly instalment". The same amount paid every month until a purchase is paid off.

**Credit event**: one row in `credit_events`: a *spend* (bought on credit), a *bill* (how much is due and by when) or a *repaid* (paid it back).

**Sender id**: the short name an SMS comes from instead of a phone number, e.g. `JM-LZYPAY`. The first two letters are the network and region; the part after the dash names the company.

**Dedupe**: removing duplicates, e.g. the same repayment reported by both your bank and LazyPay.

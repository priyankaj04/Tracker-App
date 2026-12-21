# Setting up automatic logging

All three sources only work in the **installed app** (the APK from `eas build -p android --profile preview`), not in Expo Go.

## 1. Run the migration

In the Supabase dashboard, open SQL Editor and run `supabase/migrations/3_auto.sql`. It adds the `auto_seen` table, `profiles.auto`, and allows `source = 'health'` on logs and `'sms' | 'gmail'` on transactions.

## 2. Health Connect

1. Make sure the **Health Connect** app is installed and up to date (Android 14+ has it built in).
2. Let your fitness apps write to it (Google Fit, Samsung Health, your watch's app: Settings, then Health Connect, then App permissions).
3. In Show Up: Settings, then **Log it for me**, then turn on Health Connect and allow workouts, steps, sleep and weight.
4. Pick which habit each kind goes to. It guesses from habit names ("Gym" for workouts, "Walk" for steps).

## 3. Bank SMS

Turn it on and allow "Read SMS". Only messages from bank-like senders (for example `AX-HDFCBK`, `VM-SBIUPI`) are read, and only the payment ones become expenses.

**Pay later apps (LazyPay, Snapmint, Slice):** with Bank SMS on, their messages are read too: purchases (also saved as expenses), bills with due dates, and repayments (never counted as spending). They show on Money → Pay later. Run `supabase/migrations/3_credit.sql` first. Credit is read from 20 Dec 2026 on.

> Google Play restricts the SMS permission for apps it publishes. That's fine here: the APK is installed directly, not through the Play Store.

## 4. Gmail receipts and bank alerts (needs a one-time Google Cloud setup)

Two kinds of email are read (sender, subject and Gmail's short preview only):
- **Receipts** ("Your Spotify receipt … ₹119"): the sender becomes the note.
- **Bank transaction alerts** ("INR 50.00 has been DEBITED … to RAVI"): read with the same rules as a bank SMS (`parseEmail` → `parseBankSms`), so the payee becomes the note and credits count as income. If the same payment also arrives as an SMS, it is added once.

Google only lets an app read Gmail if the app is registered. It's free.

1. Go to console.cloud.google.com and create a project (for example "Show Up").
2. **APIs & Services, then Library**: enable the **Gmail API**.
3. **OAuth consent screen**: choose External. Fill in the app name and your email. Under **Scopes**, add `.../auth/gmail.readonly`. Under **Test users**, add your own Gmail address. Leave it in "Testing": no review is needed for your own account.
4. Get your build's SHA-1 fingerprint: run `npx eas-cli@latest credentials -p android`, pick the `preview` profile, and copy the **SHA1 Fingerprint**.
5. **Credentials, then Create credentials, then OAuth client ID**:
   - Application type **Android**, package name `com.priyanka.showup`, and the SHA-1 from step 4.
6. Optional: also create a **Web application** client and put its id in `.env` as `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID=...` (an id, not a secret). Only needed if sign-in says "DEVELOPER_ERROR".
7. Rebuild the APK, then in Show Up turn on Gmail and pick your account.

In "Testing" mode Google asks you to sign in again about once a week. When that happens, the Gmail tile says so and you turn it on again.

## What's sent where

Your messages, emails and health details never leave the phone. Only the entries they turn into (amount, shop name, category, or habit and minutes) go to your Supabase account, plus the message id, so nothing is added twice.

## Signing key (why the SHA-1 matters)

Preview builds are signed with a key kept on this Mac: `credentials/show-up-upload.jks`, with its passwords in `credentials.json` (both git-ignored; `eas.json` sets `credentialsSource: "local"`). Its SHA-1 is `BC:75:2F:AB:FB:A8:4C:AF:5D:D1:70:BC:EA:D7:A9:F2:41:A3:90:C4`, and that is what the Android OAuth client in Google Cloud is registered with. Back both files up somewhere safe: without them, a new build cannot install over the old one and Gmail sign-in stops matching.

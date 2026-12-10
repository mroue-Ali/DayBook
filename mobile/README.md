# my money

A shared expense and debt tracker for two people. No backend to write or host —
Supabase provides the database, auth, and API; the app talks to it directly.

One Expo app runs in the browser during development and builds to an Android APK
when you're done.

## What it tracks

- **Actual having** — live balance across your cash, bank, and wallet accounts
- **Expenses and income** — categorised, dated, with notes
- **Due to pay** — what you owe, to whom, by when
- **Due to get** — what others owe you, with partial repayments
- **Monthly report** — where the money actually went

Everything is shared: both members of a household see and edit the same data.

## Layout

```
run.bat            start the app (this is the one you want)
build-apk.bat      build the Android APK
mobile/            the app (Expo + React Native + TypeScript)
  src/lib/         supabase client, API calls, money helpers, theme
  src/screens/     one file per screen
  src/components/  shared UI primitives
supabase/
  schema.sql       tables, views, RLS policies, RPCs — run once
```

## Setup

### 1. Create the Supabase project

1. Sign up at [supabase.com](https://supabase.com) and create a project.
2. Save the database password it shows you.
3. Open **SQL Editor**, paste in all of `supabase/schema.sql`, and run it.
4. Go to **Project Settings → API** and copy the **Project URL** and the
   **anon public** key.

### 2. Point the app at it

```bash
cd mobile
cp .env.example .env
```

Fill in both values in `mobile/.env`:

```
EXPO_PUBLIC_SUPABASE_URL=https://abcdefgh.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=eyJhbGciOi...
```

The anon key is meant to be public — it ships inside the app either way. Row
Level Security is what actually protects the data. Never put the `service_role`
key in here.

### 3. Run it

**Double-click `run.bat`.**

It checks Node, installs dependencies if they're missing, verifies your Supabase
config, and starts the app with the browser opening on its own. To also test on
a real phone, install **Expo Go** and scan the QR code it prints.

If a change doesn't show up, run `run.bat clean` to rebuild from scratch.

### 4. First run

Sign up, then choose **Create new** to make a household. Your wife signs up on
her own device, chooses **Join existing**, and enters the six-character invite
code from the **More** tab.

> If Supabase has email confirmation enabled (the default), check your inbox
> before signing in. To skip it while testing: **Authentication → Sign In / Providers
> → Email → turn off "Confirm email"**.

## Building the APK

Android only — no Apple developer account or Mac needed.

**Double-click `build-apk.bat`.** It installs `eas-cli`, signs you into a free
Expo account, and starts a cloud build, ending with a download link. Open that
link on the phone and install — Android will ask you to allow installing from
unknown sources.

One manual step it will prompt you through: the build runs on Expo's servers and
cannot read your local `mobile/.env`, so the same two values must also go into
the `env` block of the `preview` profile in `mobile/eas.json`. The script opens
that file for you if it's still blank, and refuses to build until it's filled in.

To build locally instead — requires Android Studio and the Android SDK:

```bash
cd mobile
npx eas build --platform android --profile preview --local
```

## Notes

- Money is stored as integer minor units (cents). Never floats.
- Single currency; the symbol is `CURRENCY_SYMBOL` in `mobile/src/lib/money.ts`.
- `mobile/.env` is gitignored and must never be committed.

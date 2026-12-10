@AGENTS.md


# The old app (reference only, replaced by backend/ and frontend/)

Shared expense and debt tracker for a couple. No self-hosted backend: Supabase
provides Postgres, auth, and the API. One Expo app serves both web (dev/testing)
and Android (the shipped APK).

## Layout
- `mobile/`          - the app. Expo SDK 57, React Native 0.86, TypeScript.
- `supabase/schema.sql` - tables, views, RLS policies, RPCs. Run once in the SQL editor.

See `mobile/AGENTS.md` — check the versioned Expo docs before writing Expo code.

## Conventions
- **Money is always integer minor units (cents)** in the DB and in app state.
  Convert only for display, via `formatMoney` / `parseMoney` in `src/lib/money.ts`.
  Never use floats for money.
- Single currency. `CURRENCY_SYMBOL` in `src/lib/money.ts`.
- Dates are `YYYY-MM-DD` strings. Use `today()` from `money.ts`, not
  `toISOString()`, which shifts the day across timezones.
- All DB access goes through `src/lib/api.ts`. Screens never call `supabase`
  directly. Each helper throws on error rather than returning `{ data, error }`.
- Every table is scoped by `household_id` and gated by an RLS policy calling
  `is_member(household_id)`. New tables must follow the same pattern.
- Screens refetch via `useFocusEffect`, not `useEffect`, so data is fresh on
  navigation back.

## Notes for Claude
- Never commit `mobile/.env`.
- The anon key is public by design; RLS is the security boundary. The
  `service_role` key must never appear in app code or `eas.json`.
- Changing `schema.sql` means the user has to re-run it — call that out.

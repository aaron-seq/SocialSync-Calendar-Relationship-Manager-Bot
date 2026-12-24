# Engineering decisions and validation limits

Why some parts work the way they do, and what has never been checked. Run logs and test counts live in pull requests and CI, not here.

## Draft queue transitions

**Problem.** Draft generation followed only one branch of the documented approval policy. Queue updates checked only the error field, so an update that matched no row looked like a success. Edited text was not kept in local state.

**Options.** Patch the one policy branch; centralize the policy in a pure helper and guard each transition in the SDK; or build a database state machine. Patching one branch left reproduced failures in place. A full state machine enforces more but needed a decision about a delivery worker that does not exist.

**Chosen.** A pure policy helper (`utils/automation-policy.ts`) and one conditional update per action that asks for the changed row back and requires exactly one. Templates and drafts without a known model always need review, even with `FORCE_AUTO`. Editing an approved draft returns it to review. The [approval policy](automation_policy.md) has the exact rules.

**Limits.** Approve, edit and cancel are guarded in the SDK, not in the database, so a direct database client can bypass them.

## Recurring dates

Weekly and monthly occurrences are computed from the original date, not from the previous occurrence. A monthly event on the 31st uses the last day of a shorter month and returns to the 31st. A yearly event on 29 February falls on 1 March in other years. Yearly events also show in years before the stored one. Date-only values mean the local calendar day.

Time zones change the results, so retest recurrence in three of them. From `frontend/`:

```sh
for zone in UTC Asia/Kolkata America/Los_Angeles; do
  TZ=$zone npm test -- src/utils/date-logic.test.ts src/bloc/events src/pages/calendar.integration.test.tsx src/hooks/useReminders.test.ts
done
```

## Access to tables

Supabase gave the API roles access to every new table until 30 May 2026; since then new projects get none. `database/schema.sql` grants what signed-in users need. The two database checks cover one case each: `database/tests/rls-smoke.sh` keeps the old, wider access so that the row-level security policies are all that protects the rows, and the demo test takes it away so that a missing grant fails.

## Dependencies

- `@electric-sql/pglite` (development only) is Postgres compiled to WebAssembly. `npm run demo` runs `database/schema.sql` in it, so the demo and its test use the real tables and row-level security without Docker or an account.
- Vite stays on 6 and Vitest moves with its coverage provider. Vitest 4 reports only executed files by default, so the coverage config lists the application source explicitly. [Vitest 4 migration](https://v4.vitest.dev/guide/migration.html)
- jsdom 25 depends on parse5 7, which has no fixed release for [GHSA-wp8c-jm64-5g84](https://github.com/advisories/GHSA-wp8c-jm64-5g84). jsdom 29 allows the fixed parse5 8.1.1 and matches the `engines.node` range in `frontend/package.json` (`^20.19.0 || ^22.13.0 || >=24.0.0`; CI runs Node 22). Only tests use it.
- Windows Application Control can block Rollup's native binary, which stops Vite and Vitest from starting. That is a policy on the machine, not a fault in the lockfile, and it can change from day to day; CI on Linux is the reference.
- An audit result describes known advisories for the locked versions on one day. It does not show that the app is safe.

## Never verified

[PR #3](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/pull/3) (July 2026) reports a manual run against a real Supabase project and real Groq output: contacts surviving a reload, one draft, and approve and reject. Nobody has repeated it, and most of that code has changed since. Never verified for the current code:

- A real Supabase project: deployed access rules, Realtime, persistence after reload, and races between two clients ([#7](https://github.com/aaron-seq/SocialSync-Calendar-Relationship-Manager-Bot/issues/7)). CI checks the schema on plain Postgres with a small stand-in for Supabase, and runs the app's services against the [local demo](../frontend/demo/supabase.ts).
- Real Groq output. Tests use mocked responses.
- Notifications shown by an operating system, and installing the app on a phone.
- An accessibility audit, a security audit and performance measurements.

# SocialSync

React 19 + Vite + TypeScript PWA on Supabase. All app code is in `frontend/`.

## Commands

Run from `frontend/`:

```
npm ci                # install (lockfile is authoritative)
npm run demo          # local sample-data app (no accounts, PGlite in memory)
npm run dev           # vite dev server (requires .env)
npm run lint          # eslint 9 flat config, --max-warnings 0
npm run typecheck     # tsc --noEmit (covers src/ and demo/)
npm test              # vitest run
npm run test:coverage # vitest run --coverage
npm run build         # tsc && vite build
```

CI runs `lint`, `typecheck`, `test:coverage`, date/reminder checks in three time zones (`UTC`, `Asia/Kolkata`, `America/Los_Angeles`), `build`, and the Postgres RLS smoke test (`database/tests/rls-smoke.sh`).

## Architecture

Layered, one direction only: `pages` → `bloc` → `services` → Supabase.

- `src/bloc/` — state. Custom hook-based BLoC, one per domain (`account`, `contacts`, `events`, `interactions`, `messages`).
- `src/services/` — the only place that touches Supabase or the network. `*SDK.ts` files wrap tables; `llm.service.ts` talks to Groq.
- `src/utils/` — pure functions, no I/O. `relationship-math.ts` holds the health-score and ghosting-risk formulas.
- `src/components/` — presentational. No data fetching.

Components must not import from `services/`. Go through a bloc. Exceptions: `App.tsx` imports `supabase.service.ts` (session gate) and `llm.service.ts` (`isLLMConfigured`), and `hooks/useRealtime.ts` subscribes to Supabase Realtime.

## Conventions

- Import with the `@/` alias, not relative paths that climb (`../../`).
- `date-fns` for all date math. Never construct dates by string slicing.
- Log through `@/lib/logger`, never bare `console.*`.
- Tests live beside the file (`foo.test.ts`); `setup.ts` and `public/sw.test.ts` live under `src/__tests__/`.

## Gotchas

- `llm.service.ts` returns templates when Groq is unconfigured/unavailable, with `success: true` and `modelUsed === 'fallback-template'`. `MessagesSDK` always queues templates for review. Approval rules are in `utils/automation-policy.ts` and `docs/automation_policy.md`; editing an approved draft requires renewed approval. No delivery worker exists.
- The health score in `relationship-math.ts` is a decay curve tuned by hand. Changing the constants changes every contact's displayed score — update the tests in the same commit.
- Supabase Row Level Security is defined in `database/schema.sql` (and upgrade migrations under `database/migrations/`), not in app code. A query that returns empty is usually an RLS policy or missing table grant, not a bug in the SDK layer.
- New queries in `src/services/` should also be supported in `frontend/demo/supabase.ts` so `npm run demo` stays in sync.

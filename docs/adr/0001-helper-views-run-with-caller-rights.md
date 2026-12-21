# 1. Helper views run with the caller's rights

Date: 2026-12-21. Status: accepted.

## Context

`database/schema.sql` defines three helper views over tables protected by row-level security. A Postgres view runs with its owner's rights unless it sets `security_invoker`, so the tables' policies did not apply to queries through the views. The app itself does not query the views.

## Decision

Create the views `with (security_invoker = true)` and ship `database/migrations/0001_views_security_invoker.sql` for projects created from an earlier schema. Add `database/tests/rls-smoke.sh`, which applies the schema to a throwaway local Postgres cluster and checks that one user cannot read another user's rows through the tables or the views, and run it in CI.

## Alternatives considered

- Drop the views. Smallest surface, but removes documented schema objects someone may already use.
- Add `where user_id = auth.uid()` inside each view. Duplicates the policies and drifts when they change.
- Revoke API access to the views. Leaves them unusable for the app's own users.

## Consequences

Queries through the views now return only the caller's rows. Requires Postgres 15 or later, which all current Supabase projects run. The smoke test checks SQL and policy logic on plain Postgres with a small Supabase stub; it does not replace a check on a real Supabase project (issue #7).

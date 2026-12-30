# 3. Consistent lock order, atomic interaction RPCs, and scoped Realtime

Date: 2026-12-28. Status: proposed.

## Context

Static review identified two related database correctness and security issues (issues #63 and #64):

1. **Lock-order deadlock and non-transactional interaction logging (#63).** `undo_mark_draft_sent` updated `message_queue`, deleted `interaction_logs`, then updated `contacts` and sibling `interaction_logs` rows. Meanwhile `InteractionsSDK.log()` and `remove()` orchestrated 4–5+ separate PostgREST calls from the browser, updating `interaction_logs` before `contacts` and deleting last—opposite lock order, risking AB-BA deadlocks (`40P01`) and partial writes on failure. A future or tampered `previous_last_interaction_date` could also be handed off to sibling logs.
2. **Oversized Realtime surface (#64).** `supabase_realtime` published `interaction_logs` even though no code subscribes to it, and `contacts.bloc.ts` subscribed to `contacts` without a `user_id` filter. Because Supabase documents that RLS is not applied to `DELETE` events, subscribers could observe deletion timing and primary-key UUIDs across tables.

## Decision

1. **Canonical global lock order across all mutating RPCs.** Every RPC touching these tables acquires row locks strictly in order:
   - Rank 1: `public.contacts` (`FOR NO KEY UPDATE` in per-contact RPCs; `ORDER BY id FOR UPDATE` in `delete_my_data`).
   - Rank 2: `public.message_queue`.
   - Rank 3: `public.interaction_logs`.
   Child RPCs (`mark_draft_sent`, `undo_mark_draft_sent`, `delete_interaction`) pre-read `contact_id` unlocked, lock Rank 1 first, and re-check `contact_id` on every post-lock read and write.
2. **Atomic interaction RPCs.** Replace client-side multi-request orchestration in `InteractionsSDK.log()` and `remove()` with `security invoker` SQL RPCs (`set search_path = ''`, revoked from `public, anon`, granted to `authenticated`):
   - `public.log_interaction(p_contact_id, p_interaction_type, p_platform default null, p_summary default null, p_interaction_date default null) returns jsonb`: requires `auth.uid() is not null` (`28000`), rejects non-finite dates and dates more than 5 minutes in the future (`22023`), trims blank summaries via `nullif(btrim(p_summary), '')`, and updates `contacts.last_interaction_date` only for non-`NOTE` rows.
   - `public.delete_interaction(p_log_id) returns jsonb`: requires `auth.uid() is not null` (`28000`), restores `contacts.last_interaction_date` and hands off the capped previous date to sibling logs for non-`NOTE` rows, and leaves `message_queue` untouched when deleting a `MESSAGE_SENT` log.
3. **Cap `previous_last_interaction_date` saves and hand-offs.** Both `mark_draft_sent` / `log_interaction` store `null` instead of a date greater than the event timestamp, and both `undo_mark_draft_sent` / `delete_interaction` cap `v_handoff` to `null` when `previous_last_interaction_date > interaction_date`.
4. **Shrink and scope Realtime.** Remove `public.interaction_logs` from `supabase_realtime` via migration `0004` (guarded with `if exists`), add `enabled?: boolean` to `useRealtime`, and resolve `userId` in `contacts.bloc.ts` so the `contacts` subscription stays disabled until `userId` is known and passes `filter: user_id=eq.${userId}`.
5. **Catalog checks and section numbering.** Extend `database/tests/catalog-checks.sql` to assert no non-extension `security definer` functions in `public` and that `supabase_realtime` publishes exactly `contacts, events, message_queue`. Renumber the duplicate `-- 9.` headings in `database/schema.sql` to `-- 9. HELPER VIEWS`, `-- 10. REALTIME`, `-- 11. DELETE ALL MY DATA`, and `-- 12. TABLE ACCESS`.

## Alternatives considered

- **Postgres advisory locks.** Adds a parallel locking mechanism and extra key derivation without simplifying row-level RLS checks.
- **`security definer` RPCs.** Unnecessarily bypasses RLS; `security invoker` keeps the existing policy boundary intact.
- **Keeping client-side rollback and serialization (`InteractionNotSyncedError`, `previousDates`, `lastRemoval`).** Cannot prevent cross-tab/cross-device races or AB-BA deadlocks with SQL RPCs.
- **Private authorized Broadcast topics or disabling `DELETE` events for `events` and `message_queue`.** Deferred for evaluation alongside live two-user Supabase testing in issue #7 because those tables do not carry a `user_id` column directly.

## Consequences

- Existing Supabase projects need `database/migrations/0004_lock_order_and_interaction_rpcs.sql` applied; without it, logging or deleting interactions fails cleanly with an RPC error instead of making partial writes.
- `InteractionNotSyncedError`, client-side `previousDates` tracking, and the `lastRemoval` serialization queue are removed from the frontend; the `removals` deduplication map remains.
- `catalog-checks.sql` and `rls-smoke.sql` verify single-session SQL semantics, permissions, bounds, and hand-off capping. Live two-session Postgres deadlock reproduction and two-user Realtime verification remain pending on a disposable Supabase project (issue #7).
- **Supabase `DELETE` filter caveat:** Because RLS strips non-PK columns from `old_record` on `DELETE` even with `REPLICA IDENTITY FULL`, `filter: user_id=eq.${userId}` on `contacts` must be verified on a live Supabase project (#7) to confirm cross-tab `DELETE` events are not silently dropped.

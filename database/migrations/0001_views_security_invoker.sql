-- For projects created from an earlier schema.sql: run the helper views with
-- the caller's rights so the tables' row-level security policies apply to them.
-- Safe to run more than once. Needs Postgres 15+ (all current Supabase projects).
alter view if exists upcoming_events_with_contacts set (security_invoker = true);
alter view if exists pending_review_messages set (security_invoker = true);
alter view if exists contact_health_dashboard set (security_invoker = true);

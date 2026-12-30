-- Two synthetic users. User B and a caller with no session must see none of
-- user A's rows in any table or view, and must not be able to change them, add
-- to them or attach their own rows to them. User A must see exactly their own
-- rows.
\set ON_ERROR_STOP on

insert into auth.users (id) values
  ('00000000-0000-0000-0000-00000000000a'),
  ('00000000-0000-0000-0000-00000000000b');

insert into contacts (id, user_id, full_name) values
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'Contact of A'),
  ('10000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'Contact of B'),
  ('10000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-00000000000b', 'Second contact of B');
insert into events (id, contact_id, event_type, event_date) values
  ('20000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000a', 'BIRTHDAY', current_date + 10),
  ('20000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-00000000000b', 'BIRTHDAY', current_date + 10),
  ('20000000-0000-0000-0000-0000000000b2', '10000000-0000-0000-0000-0000000000b2', 'BIRTHDAY', current_date + 10);
insert into message_queue (id, contact_id, event_id, generated_content, status) values
  ('30000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000a',
   '20000000-0000-0000-0000-00000000000a', 'Draft for A', 'WAITING_FOR_REVIEW'),
  ('30000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-00000000000b',
   '20000000-0000-0000-0000-00000000000b', 'Draft for B', 'WAITING_FOR_REVIEW'),
  ('30000000-0000-0000-0000-0000000000b2', '10000000-0000-0000-0000-0000000000b2',
   '20000000-0000-0000-0000-0000000000b2', 'Second draft for B', 'WAITING_FOR_REVIEW');
insert into interaction_logs (contact_id, interaction_type) values
  ('10000000-0000-0000-0000-00000000000a', 'CALL'),
  ('10000000-0000-0000-0000-00000000000b', 'CALL');
insert into user_assets (user_id, asset_name, asset_value) values
  ('00000000-0000-0000-0000-00000000000a', 'Asset of A', 'value'),
  ('00000000-0000-0000-0000-00000000000b', 'Asset of B', 'value');
insert into user_preferences (user_id) values
  ('00000000-0000-0000-0000-00000000000a'),
  ('00000000-0000-0000-0000-00000000000b');

create function pg_temp.visible_rows_of_a() returns table (source text, n bigint)
language sql as $$
  select 'contacts', count(*) from contacts where user_id = '00000000-0000-0000-0000-00000000000a'
  union all select 'events', count(*) from events
    where contact_id = '10000000-0000-0000-0000-00000000000a'
  union all select 'message_queue', count(*) from message_queue
    where contact_id = '10000000-0000-0000-0000-00000000000a'
  union all select 'interaction_logs', count(*) from interaction_logs
    where contact_id = '10000000-0000-0000-0000-00000000000a'
  union all select 'user_assets', count(*) from user_assets
    where user_id = '00000000-0000-0000-0000-00000000000a'
  union all select 'user_preferences', count(*) from user_preferences
    where user_id = '00000000-0000-0000-0000-00000000000a'
  union all select 'upcoming_events_with_contacts', count(*) from upcoming_events_with_contacts
    where contact_id = '10000000-0000-0000-0000-00000000000a'
  union all select 'pending_review_messages', count(*) from pending_review_messages
    where contact_id = '10000000-0000-0000-0000-00000000000a'
  union all select 'contact_health_dashboard', count(*) from contact_health_dashboard
    where id = '10000000-0000-0000-0000-00000000000a'
$$;
grant execute on function pg_temp.visible_rows_of_a() to anon, authenticated;

create function pg_temp.expect_none(who text) returns void language plpgsql as $$
declare r record; total bigint := 0;
begin
  for r in select * from pg_temp.visible_rows_of_a() loop
    if r.n > 0 then
      raise warning '% can see % row(s) of user A in %', who, r.n, r.source;
      total := total + r.n;
    end if;
  end loop;
  if total > 0 then
    raise exception 'RLS smoke test FAILED: % can see % of user A''s rows', who, total;
  end if;
end $$;
grant execute on function pg_temp.expect_none(text) to anon, authenticated;

-- Write attempts. The updates and deletes have no WHERE clause on purpose: a
-- filter also applies the SELECT policy, which would hide a weak UPDATE or
-- DELETE policy. b_rows is how many of their own rows user B changes, or null
-- when the policies must refuse the statement.
create temp table attempts (statement text, b_rows int);
insert into attempts values
  ($$update contacts set full_name = 'changed by B'$$, 2),
  ($$update events set notes = 'changed by B'$$, 2),
  ($$update message_queue set generated_content = 'changed by B'$$, 2),
  ($$update interaction_logs set summary = 'changed by B'$$, 1),
  ($$update user_assets set asset_value = 'changed by B'$$, 1),
  ($$update user_preferences set timezone = 'changed by B'$$, 1),
  -- Take over rows
  ($$update contacts set user_id = '00000000-0000-0000-0000-00000000000b'$$, 2),
  ($$update events set contact_id = '10000000-0000-0000-0000-00000000000b'$$, 2),
  ($$update message_queue set contact_id = '10000000-0000-0000-0000-00000000000b', event_id = null$$, 2),
  ($$update interaction_logs set contact_id = '10000000-0000-0000-0000-00000000000b'$$, 1),
  ($$update user_assets set user_id = '00000000-0000-0000-0000-00000000000b'$$, 1),
  ($$update user_preferences set user_id = '00000000-0000-0000-0000-00000000000b'$$, 1),
  -- Give rows to user A
  ($$update contacts set user_id = '00000000-0000-0000-0000-00000000000a'$$, null),
  ($$update events set contact_id = '10000000-0000-0000-0000-00000000000a'$$, null),
  ($$update message_queue set contact_id = '10000000-0000-0000-0000-00000000000a', event_id = null$$, null),
  ($$update interaction_logs set contact_id = '10000000-0000-0000-0000-00000000000a'$$, null),
  ($$update user_assets set user_id = '00000000-0000-0000-0000-00000000000a'$$, null),
  ($$update user_preferences set user_id = '00000000-0000-0000-0000-00000000000a'$$, null),
  -- Attach rows to user A's, or to rows of another contact of the same user
  ($$update message_queue set event_id = '20000000-0000-0000-0000-00000000000a'$$, null),
  ($$update message_queue set event_id = '20000000-0000-0000-0000-0000000000b2'$$, null),
  ($$insert into message_queue (contact_id, event_id)
     values ('10000000-0000-0000-0000-00000000000b', '20000000-0000-0000-0000-00000000000a')$$, null),
  ($$insert into message_queue (contact_id, event_id)
     values ('10000000-0000-0000-0000-00000000000b', '20000000-0000-0000-0000-0000000000b2')$$, null),
  ($$update interaction_logs set message_queue_id = '30000000-0000-0000-0000-00000000000a'$$, null),
  ($$update interaction_logs set message_queue_id = '30000000-0000-0000-0000-0000000000b2'$$, null),
  ($$insert into interaction_logs (contact_id, interaction_type, message_queue_id)
     values ('10000000-0000-0000-0000-00000000000b', 'MESSAGE_SENT', '30000000-0000-0000-0000-00000000000a')$$, null),
  ($$insert into interaction_logs (contact_id, interaction_type, message_queue_id)
     values ('10000000-0000-0000-0000-00000000000b', 'MESSAGE_SENT', '30000000-0000-0000-0000-0000000000b2')$$, null),
  ($$delete from contacts$$, 2),
  ($$delete from events$$, 2),
  ($$delete from message_queue$$, 2),
  ($$delete from interaction_logs$$, 1),
  ($$delete from user_assets$$, 1),
  ($$delete from user_preferences$$, 1),
  -- Create rows for user A
  ($$insert into contacts (user_id, full_name)
     values ('00000000-0000-0000-0000-00000000000a', 'planted')$$, null),
  ($$insert into events (contact_id, event_type, event_date)
     values ('10000000-0000-0000-0000-00000000000a', 'CUSTOM', current_date)$$, null),
  ($$insert into message_queue (contact_id, generated_content)
     values ('10000000-0000-0000-0000-00000000000a', 'planted')$$, null),
  ($$insert into interaction_logs (contact_id, interaction_type)
     values ('10000000-0000-0000-0000-00000000000a', 'NOTE')$$, null),
  ($$insert into user_assets (user_id, asset_name, asset_value)
     values ('00000000-0000-0000-0000-00000000000a', 'planted', 'planted')$$, null),
  ($$insert into user_preferences (user_id)
     values ('00000000-0000-0000-0000-00000000000a')$$, null);
grant select on attempts to anon, authenticated;

-- A digest of everything user A owns, read past the policies (security definer).
create function pg_temp.rows_of_a() returns table (source text, digest text)
language sql security definer as $$
  select 'contacts', md5(string_agg(t::text, ',' order by id)) from contacts t
    where user_id = '00000000-0000-0000-0000-00000000000a'
  union all select 'events', md5(string_agg(t::text, ',' order by id)) from events t
    where contact_id = '10000000-0000-0000-0000-00000000000a'
  union all select 'message_queue', md5(string_agg(t::text, ',' order by id)) from message_queue t
    where contact_id = '10000000-0000-0000-0000-00000000000a'
  union all select 'interaction_logs', md5(string_agg(t::text, ',' order by id)) from interaction_logs t
    where contact_id = '10000000-0000-0000-0000-00000000000a'
  union all select 'user_assets', md5(string_agg(t::text, ',' order by id)) from user_assets t
    where user_id = '00000000-0000-0000-0000-00000000000a'
  union all select 'user_preferences', md5(string_agg(t::text, ',' order by id)) from user_preferences t
    where user_id = '00000000-0000-0000-0000-00000000000a'
$$;
create temp table baseline as select * from pg_temp.rows_of_a();
grant select on baseline to anon, authenticated;

-- Runs one attempt as the current role, checks it, and rolls it back.
create function pg_temp.attempt(who text, statement text, expected int) returns void
language plpgsql as $$
declare changed text; touched int;
begin
  execute statement;
  get diagnostics touched = row_count;
  select string_agg(source, ', ') into changed
    from (select * from pg_temp.rows_of_a() except select * from baseline) d;
  if changed is not null then
    raise exception 'RLS smoke test FAILED: % changed user A''s % with: %', who, changed, statement;
  elsif expected is null then
    raise exception 'RLS smoke test FAILED: % was not refused: %', who, statement;
  elsif touched <> expected then
    raise exception 'RLS smoke test FAILED: % changed % row(s), expected %, with: %', who, touched, expected, statement;
  end if;
  raise exception sqlstate 'RB001' using message = 'as expected; roll back';
exception
  when sqlstate 'RB001' then null;
  when insufficient_privilege then
    if expected is not null then
      raise exception 'RLS smoke test FAILED: % got "%" from: %', who, sqlerrm, statement;
    end if;
end $$;

-- User B
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false) \g /dev/null
select pg_temp.expect_none('user B') \g /dev/null

select pg_temp.attempt('user B', statement, b_rows) from attempts \g /dev/null

-- Callers with no session: they change no rows and cannot insert.
reset role;
set role anon;
select set_config('request.jwt.claim.sub', '', false) \g /dev/null
select pg_temp.expect_none('an anonymous caller') \g /dev/null
select pg_temp.attempt('an anonymous caller', statement, case when statement not like 'insert%' then 0 end)
  from attempts \g /dev/null
reset role;
set role authenticated;
select pg_temp.expect_none('a signed-in role with no user') \g /dev/null
select pg_temp.attempt('a signed-in role with no user', statement, case when statement not like 'insert%' then 0 end)
  from attempts \g /dev/null

-- User A sees exactly their own rows.
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false) \g /dev/null
do $$
declare r record;
begin
  for r in select * from pg_temp.visible_rows_of_a() loop
    if r.n <> 1 then
      raise exception 'RLS smoke test FAILED: user A sees % row(s) in %, expected 1', r.n, r.source;
    end if;
  end loop;
  if (select count(*) from contacts) <> 1 then
    raise exception 'RLS smoke test FAILED: user A sees another user''s contact';
  end if;
end $$;

-- Still user A: contact_health_dashboard counts each event and draft once.
do $$
declare upcoming int; pending int;
begin
  insert into events (contact_id, event_type, event_date)
    values ('10000000-0000-0000-0000-00000000000a', 'CUSTOM', current_date + 20);
  insert into message_queue (id, contact_id, status, platform_used) values
    ('30000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-00000000000a', 'WAITING_FOR_REVIEW', 'SMS'),
    ('30000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-00000000000a', 'CANCELLED', 'SMS');
  select upcoming_events_count, pending_messages into upcoming, pending from contact_health_dashboard;
  if upcoming <> 2 or pending <> 2 then
    raise exception 'Smoke test FAILED: contact_health_dashboard counts % events and % drafts, expected 2 and 2', upcoming, pending;
  end if;
end $$;

-- Mark as sent and undo, on user A's first draft.
create function pg_temp.expect_error(statement text, pattern text) returns void language plpgsql as $$
begin
  begin
    execute statement;
  exception when others then
    if sqlerrm not like pattern then
      raise exception 'Smoke test FAILED: expected "%", got "%" from: %', pattern, sqlerrm, statement;
    end if;
    return;
  end;
  raise exception 'Smoke test FAILED: no error from: %', statement;
end $$;

create function pg_temp.expect_sqlstate(statement text, want_state text) returns void language plpgsql as $$
begin
  begin
    execute statement;
  exception when others then
    if sqlstate <> want_state then
      raise exception 'Smoke test FAILED: expected sqlstate %, got % ("%") from: %', want_state, sqlstate, sqlerrm, statement;
    end if;
    return;
  end;
  raise exception 'Smoke test FAILED: no error (expected sqlstate %) from: %', want_state, statement;
end $$;

-- touchpoints: the contact's logs other than notes; the seeded call is one.
create function pg_temp.expect_state(step text, status text, touchpoints int, last_contact timestamptz) returns void
language plpgsql as $$
declare
  want text := concat_ws(' / ', status, status = 'SENT', touchpoints, last_contact);
  got text;
begin
  select concat_ws(' / ', d.status, d.actual_sent_time is not null,
      (select count(*) from interaction_logs l where l.contact_id = c.id and l.interaction_type <> 'NOTE'),
      c.last_interaction_date)
    into got from message_queue d join contacts c on c.id = d.contact_id
    where d.id = '30000000-0000-0000-0000-00000000000a';
  if got is distinct from want then
    raise exception 'Smoke test FAILED: %: got "%", expected "%"', step, got, want;
  end if;
end $$;

do $$
declare
  a constant uuid := '10000000-0000-0000-0000-00000000000a';
  d1 constant uuid := '30000000-0000-0000-0000-00000000000a';
  d2 constant uuid := '30000000-0000-0000-0000-0000000000a2';
  mark constant text := format('select mark_draft_sent(%L)', d1);
  undo constant text := format('select undo_mark_draft_sent(%L)', d1);
  t0 constant timestamptz := now();              -- constant within this block
  call_date constant timestamptz := t0 - interval '40 days';
  manual constant timestamptz := t0 - interval '30 days';  -- a date with no log behind it
  other_status text;
begin
  update interaction_logs set interaction_date = call_date;
  insert into interaction_logs (contact_id, interaction_type, interaction_date)
    values (a, 'NOTE', t0 - interval '1 day');   -- a note is not a touchpoint
  update contacts set last_interaction_date = manual;

  perform pg_temp.expect_error(mark, 'Draft is unavailable or not approved%');
  perform pg_temp.expect_error(undo, 'Draft is unavailable or not marked as sent%');
  perform pg_temp.expect_state('refused while waiting for review', 'WAITING_FOR_REVIEW', 1, manual);
  perform pg_temp.expect_error(format('select mark_draft_sent(%L)', gen_random_uuid()), 'Draft is unavailable%');
  foreach other_status in array array['PENDING_GENERATION', 'CANCELLED', 'FAILED'] loop
    update message_queue set status = other_status where id = d1;
    perform pg_temp.expect_error(mark, 'Draft is unavailable or not approved%');
    perform pg_temp.expect_error(undo, 'Draft is unavailable or not marked as sent%');
  end loop;

  update message_queue set status = 'APPROVED_WAITING', platform_used = 'SMS' where id in (d1, d2);
  execute mark;
  perform pg_temp.expect_state('marked', 'SENT', 2, t0);
  if not exists (select 1 from interaction_logs where message_queue_id = d1 and contact_id = a
      and interaction_type = 'MESSAGE_SENT' and platform = 'SMS' and interaction_date = t0) then
    raise exception 'Smoke test FAILED: the log is not a MESSAGE_SENT linked to the draft, on its platform';
  end if;
  perform pg_temp.expect_error(mark, 'Draft is unavailable or not approved%');
  perform pg_temp.expect_error(format($q$insert into interaction_logs (contact_id, interaction_type, message_queue_id)
    values (%L, 'MESSAGE_SENT', %L)$q$, a, d1), 'duplicate key%idx_interaction_logs_message_queue%');
  perform pg_temp.expect_state('marked twice', 'SENT', 2, t0);

  execute undo;
  perform pg_temp.expect_state('undone', 'APPROVED_WAITING', 1, manual);
  perform pg_temp.expect_error(undo, 'Draft is unavailable or not marked as sent%');
  perform pg_temp.expect_state('undone twice', 'APPROVED_WAITING', 1, manual);

  -- No date before the mark: undo falls back to the newest remaining touchpoint.
  update contacts set last_interaction_date = null;
  execute mark;
  execute undo;
  perform pg_temp.expect_state('undone with no earlier date', 'APPROVED_WAITING', 1, call_date);

  -- A date already in the future is neither moved back by the mark nor by undo,
  -- and the future date is not saved into previous_last_interaction_date.
  update contacts set last_interaction_date = t0 + interval '2 days';
  execute mark;
  perform pg_temp.expect_state('marked with a later date', 'SENT', 2, t0 + interval '2 days');
  if (select previous_last_interaction_date from interaction_logs where message_queue_id = d1) is not null then
    raise exception 'Smoke test FAILED: mark_draft_sent saved a future previous_last_interaction_date';
  end if;
  execute undo;
  perform pg_temp.expect_state('undone with a later date', 'APPROVED_WAITING', 1, t0 + interval '2 days');

  -- Users can write their own logs, so the saved date may be anything: undo
  -- never uses it to move the date forward, nor hands a future date to a sibling.
  update contacts set last_interaction_date = manual;
  execute mark;
  update interaction_logs set previous_last_interaction_date = t0 + interval '5 days' where message_queue_id = d1;
  execute undo;
  perform pg_temp.expect_state('undone with a tampered saved date', 'APPROVED_WAITING', 1, call_date);

  -- Sibling hand-off cap on undo_mark_draft_sent.
  update contacts set last_interaction_date = manual;
  execute mark;
  update interaction_logs set interaction_date = t0 - interval '1 hour',
    previous_last_interaction_date = t0 + interval '5 days' where message_queue_id = d1;
  update contacts set last_interaction_date = t0 - interval '1 hour';
  perform mark_draft_sent(d2);
  execute undo;
  if (select previous_last_interaction_date from interaction_logs where message_queue_id = d2) is not null then
    raise exception 'Smoke test FAILED: undo_mark_draft_sent handed off a future previous_last_interaction_date';
  end if;
  perform undo_mark_draft_sent(d2);
  perform pg_temp.expect_state('sibling cap undone back to call_date', 'APPROVED_WAITING', 1, call_date);

  -- A manual change after the mark, even to an older date, survives undo.
  execute mark;
  update contacts set last_interaction_date = t0 - interval '10 days';
  execute undo;
  perform pg_temp.expect_state('undone after a manual change', 'APPROVED_WAITING', 1, t0 - interval '10 days');

  -- So does another touchpoint logged after the mark.
  execute mark;
  insert into interaction_logs (contact_id, interaction_type, interaction_date) values (a, 'CALL', t0 + interval '1 hour');
  update contacts set last_interaction_date = t0 + interval '1 hour';
  execute undo;
  perform pg_temp.expect_state('undone after another touchpoint', 'APPROVED_WAITING', 2, t0 + interval '1 hour');
  delete from interaction_logs where interaction_date = t0 + interval '1 hour';

  -- Two drafts marked an hour apart, undone oldest first.
  update contacts set last_interaction_date = manual;
  execute mark;
  update interaction_logs set interaction_date = t0 - interval '1 hour' where message_queue_id = d1;
  update contacts set last_interaction_date = t0 - interval '1 hour';
  perform mark_draft_sent(d2);
  execute undo;
  perform pg_temp.expect_state('older of two marks undone', 'APPROVED_WAITING', 2, t0);
  perform undo_mark_draft_sent(d2);
  perform pg_temp.expect_state('both marks undone', 'APPROVED_WAITING', 1, manual);

  -- Without its log there is nothing to undo, and the draft stays sent.
  execute mark;
  delete from interaction_logs where message_queue_id = d1;
  perform pg_temp.expect_error(undo, 'The contact log for this draft was already deleted%');
  perform pg_temp.expect_state('undo refused without a log', 'SENT', 1, t0);

  -- Deleting a sent draft keeps the contact log.
  perform mark_draft_sent(d2);
  delete from message_queue where id = d2;
  perform pg_temp.expect_state('second draft deleted', 'SENT', 2, t0);

  update message_queue set status = 'APPROVED_WAITING', actual_sent_time = null where id = d1;
end $$;

-- Nobody else can mark or undo user A's draft, approved or sent.
create function pg_temp.expect_only_a_can(statement text, refusal text) returns void language plpgsql as $$
begin
  truncate baseline;
  insert into baseline select * from pg_temp.rows_of_a();
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', true);
  perform set_config('role', 'authenticated', true);
  perform pg_temp.expect_error(statement, refusal);
  perform set_config('request.jwt.claim.sub', '', true);
  perform pg_temp.expect_error(statement, refusal);
  perform set_config('role', 'anon', true);
  perform pg_temp.expect_error(statement, 'permission denied for function%');
  perform set_config('role', 'none', true);
  if exists (select * from pg_temp.rows_of_a() except select * from baseline) then
    raise exception 'RLS smoke test FAILED: a refused call changed user A''s rows: %', statement;
  end if;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', true);
  perform set_config('role', 'authenticated', true);
  execute statement;
  perform set_config('role', 'none', true);
end $$;
reset role;
select pg_temp.expect_only_a_can($$select mark_draft_sent('30000000-0000-0000-0000-00000000000a')$$,
  'Draft is unavailable%') \g /dev/null
-- Still hidden from user B now that A has a sent draft and a last-contact date:
-- a policy that opens up only some rows would pass the first check above.
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false) \g /dev/null
select pg_temp.expect_none('user B, after a mark,') \g /dev/null
reset role;
select pg_temp.expect_only_a_can($$select undo_mark_draft_sent('30000000-0000-0000-0000-00000000000a')$$,
  'Draft is unavailable%') \g /dev/null

-- Atomic log_interaction / delete_interaction RPC matrix (as user A, then isolation checks).
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false) \g /dev/null
do $$
declare
  a constant uuid := '10000000-0000-0000-0000-00000000000a';
  d1 constant uuid := '30000000-0000-0000-0000-00000000000a';
  t0 constant timestamptz := now();
  call_date constant timestamptz := t0 - interval '40 days';
  manual constant timestamptz := t0 - interval '30 days';
  res jsonb;
  del jsonb;
  id_note uuid;
  id_back uuid;
  id_now uuid;
  id_skew uuid;
  id_l1 uuid;
  id_l2 uuid;
  id_sent uuid;
begin
  -- Reset contact state cleanly (d1 is APPROVED_WAITING; remove orphan logs
  -- left by earlier mark/delete tests so only the seeded CALL remains).
  delete from interaction_logs where contact_id = a and interaction_type <> 'CALL';
  update interaction_logs set interaction_date = call_date where contact_id = a and interaction_type = 'CALL';
  update contacts set last_interaction_date = manual where id = a;

  -- NOTE does not touch last_interaction_date, and trims blank summary to null.
  res := public.log_interaction(a, 'NOTE', null, '   ', null);
  if not (res ? 'id' and res ? 'contact_id' and res ? 'interaction_date')
    or res->>'contact_id' <> a::text
    or res->'summary' <> 'null'::jsonb
    or (res->>'interaction_date')::timestamptz <> t0 then
    raise exception 'Smoke test FAILED: NOTE log_interaction returned unexpected payload %', res;
  end if;
  id_note := (res->>'id')::uuid;
  perform pg_temp.expect_state('NOTE logged', 'APPROVED_WAITING', 1, manual);
  del := public.delete_interaction(id_note);
  if not (del ? 'id' and del ? 'contact_id' and del ? 'interaction_date')
    or del->>'id' <> id_note::text
    or del->>'contact_id' <> a::text then
    raise exception 'Smoke test FAILED: NOTE delete_interaction returned unexpected payload %', del;
  end if;
  perform pg_temp.expect_state('NOTE deleted', 'APPROVED_WAITING', 1, manual);

  -- Back-dated touchpoint does not move last_interaction_date backward and trims summary.
  res := public.log_interaction(a, 'CALL', 'PHONE', '  caught up  ', t0 - interval '35 days');
  id_back := (res->>'id')::uuid;
  if res->>'summary' <> 'caught up'
     or not (res ? 'previous_last_interaction_date')
     or res->'previous_last_interaction_date' <> 'null'::jsonb then
    raise exception 'Smoke test FAILED: back-dated log_interaction payload %', res;
  end if;
  perform pg_temp.expect_state('back-dated CALL logged', 'APPROVED_WAITING', 2, manual);
  perform public.delete_interaction(id_back);
  perform pg_temp.expect_state('back-dated CALL deleted', 'APPROVED_WAITING', 1, manual);

  -- Omitted / null date defaults to now(), and delete restores manual date.
  res := public.log_interaction(a, 'MEETING');
  id_now := (res->>'id')::uuid;
  if (res->>'interaction_date')::timestamptz <> t0 then
    raise exception 'Smoke test FAILED: default date was not now(): %', res;
  end if;
  perform pg_temp.expect_state('default-date MEETING logged', 'APPROVED_WAITING', 2, t0);
  perform public.delete_interaction(id_now);
  perform pg_temp.expect_state('default-date MEETING deleted', 'APPROVED_WAITING', 1, manual);

  -- Double delete fails with P0002.
  perform pg_temp.expect_sqlstate(format('select public.delete_interaction(%L)', id_now), 'P0002');

  -- Date bounds: +6m, infinity, -infinity fail with 22023; +4m passes.
  perform pg_temp.expect_sqlstate(
    format('select public.log_interaction(%L, %L, null, null, %L::timestamptz)', a, 'CALL', t0 + interval '6 minutes'),
    '22023');
  perform pg_temp.expect_sqlstate(
    format('select public.log_interaction(%L, %L, null, null, %L::timestamptz)', a, 'CALL', 'infinity'),
    '22023');
  perform pg_temp.expect_sqlstate(
    format('select public.log_interaction(%L, %L, null, null, %L::timestamptz)', a, 'CALL', '-infinity'),
    '22023');
  res := public.log_interaction(a, 'CALL', 'PHONE', null, t0 + interval '4 minutes');
  id_skew := (res->>'id')::uuid;
  perform pg_temp.expect_state('4-minute future skew allowed', 'APPROVED_WAITING', 2, t0 + interval '4 minutes');
  perform public.delete_interaction(id_skew);
  perform pg_temp.expect_state('4-minute future skew deleted', 'APPROVED_WAITING', 1, manual);

  -- Future last_interaction_date is not saved in log_interaction either.
  update contacts set last_interaction_date = t0 + interval '2 days' where id = a;
  res := public.log_interaction(a, 'CALL', 'PHONE', null, t0);
  id_l1 := (res->>'id')::uuid;
  if not (res ? 'previous_last_interaction_date')
     or res->'previous_last_interaction_date' <> 'null'::jsonb then
    raise exception 'Smoke test FAILED: log_interaction saved a future previous_last_interaction_date: %', res;
  end if;
  perform pg_temp.expect_state('logged with future contact date', 'APPROVED_WAITING', 2, t0 + interval '2 days');
  perform public.delete_interaction(id_l1);
  perform pg_temp.expect_state('deleted with future contact date', 'APPROVED_WAITING', 1, t0 + interval '2 days');

  -- Sibling hand-off cap on delete_interaction.
  update contacts set last_interaction_date = manual where id = a;
  res := public.log_interaction(a, 'CALL', 'PHONE', null, t0 - interval '1 hour');
  id_l1 := (res->>'id')::uuid;
  res := public.log_interaction(a, 'CALL', 'PHONE', null, t0);
  id_l2 := (res->>'id')::uuid;
  update interaction_logs set previous_last_interaction_date = t0 + interval '5 days' where id = id_l1;
  perform public.delete_interaction(id_l1);
  if (select previous_last_interaction_date from interaction_logs where id = id_l2) is not null then
    raise exception 'Smoke test FAILED: delete_interaction handed off a future previous_last_interaction_date';
  end if;
  perform pg_temp.expect_state('sibling cap l1 deleted', 'APPROVED_WAITING', 2, t0);
  perform public.delete_interaction(id_l2);
  perform pg_temp.expect_state('sibling cap l2 deleted back to call_date', 'APPROVED_WAITING', 1, call_date);

  -- Deleting a MESSAGE_SENT log leaves the draft SENT.
  perform public.mark_draft_sent(d1);
  select id into strict id_sent from interaction_logs where message_queue_id = d1;
  perform public.delete_interaction(id_sent);
  perform pg_temp.expect_state('MESSAGE_SENT deleted leaves draft SENT', 'SENT', 1, call_date);
  perform pg_temp.expect_error(format('select public.undo_mark_draft_sent(%L)', d1),
    'The contact log for this draft was already deleted%');

  -- Restore draft + seed a fresh log for isolation tests below.
  update message_queue set status = 'APPROVED_WAITING', actual_sent_time = null where id = d1;
  update contacts set last_interaction_date = manual where id = a;
end $$;

-- Auth and cross-user isolation for log_interaction and delete_interaction.
reset role;
do $$
declare
  a_contact constant uuid := '10000000-0000-0000-0000-00000000000a';
  a_log uuid;
begin
  select id into strict a_log from interaction_logs where contact_id = a_contact and interaction_type = 'CALL' limit 1;
  truncate baseline;
  insert into baseline select * from pg_temp.rows_of_a();

  -- User B cannot log against or delete user A's records.
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', true);
  perform set_config('role', 'authenticated', true);
  perform pg_temp.expect_sqlstate(format('select public.log_interaction(%L, %L)', a_contact, 'CALL'), 'P0002');
  perform pg_temp.expect_sqlstate(format('select public.delete_interaction(%L)', a_log), 'P0002');

  -- Authenticated with empty sub raises 28000.
  perform set_config('request.jwt.claim.sub', '', true);
  perform pg_temp.expect_sqlstate(format('select public.log_interaction(%L, %L)', a_contact, 'CALL'), '28000');
  perform pg_temp.expect_sqlstate(format('select public.delete_interaction(%L)', a_log), '28000');

  -- anon is denied execute (42501).
  perform set_config('role', 'anon', true);
  perform pg_temp.expect_sqlstate(format('select public.log_interaction(%L, %L)', a_contact, 'CALL'), '42501');
  perform pg_temp.expect_sqlstate(format('select public.delete_interaction(%L)', a_log), '42501');

  perform set_config('role', 'none', true);
  if exists (select * from pg_temp.rows_of_a() except select * from baseline) then
    raise exception 'RLS smoke test FAILED: refused interaction RPC calls changed user A''s rows';
  end if;
end $$;

do $$ begin raise notice 'RLS smoke test passed'; end $$;

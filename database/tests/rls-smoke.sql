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
  raise notice 'RLS smoke test passed';
end $$;

-- Two synthetic users. User B and an anonymous caller with no session must see
-- none of user A's rows in any table or view, and must not be able to change
-- them. User A must see exactly their own rows.
\set ON_ERROR_STOP on

insert into auth.users (id) values
  ('00000000-0000-0000-0000-00000000000a'),
  ('00000000-0000-0000-0000-00000000000b');

insert into contacts (id, user_id, full_name) values
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'Contact of A'),
  ('10000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'Contact of B');
insert into events (contact_id, event_type, event_date)
  values ('10000000-0000-0000-0000-00000000000a', 'BIRTHDAY', current_date + 10);
insert into message_queue (contact_id, generated_content, status)
  values ('10000000-0000-0000-0000-00000000000a', 'Draft for A', 'WAITING_FOR_REVIEW');
insert into interaction_logs (contact_id, interaction_type)
  values ('10000000-0000-0000-0000-00000000000a', 'CALL');
insert into user_assets (user_id, asset_name, asset_value)
  values ('00000000-0000-0000-0000-00000000000a', 'Asset of A', 'value');
insert into user_preferences (user_id)
  values ('00000000-0000-0000-0000-00000000000a');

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

-- User B
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false) \g /dev/null
select pg_temp.expect_none('user B') \g /dev/null

update contacts set full_name = 'changed by B' where user_id = '00000000-0000-0000-0000-00000000000a';
delete from contacts where user_id = '00000000-0000-0000-0000-00000000000a';
do $$
begin
  begin
    insert into contacts (user_id, full_name)
      values ('00000000-0000-0000-0000-00000000000a', 'planted by B');
    raise exception 'RLS smoke test FAILED: user B created a contact owned by user A';
  exception when insufficient_privilege then null;
  end;
end $$;

-- Anonymous caller with no session
reset role;
set role anon;
select set_config('request.jwt.claim.sub', '', false) \g /dev/null
select pg_temp.expect_none('an anonymous caller') \g /dev/null

-- User A sees exactly their own rows, and B's write attempts changed nothing.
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
  if exists (select 1 from contacts where full_name in ('changed by B', 'planted by B')) then
    raise exception 'RLS smoke test FAILED: user B changed user A''s contacts';
  end if;
  if (select count(*) from contacts) <> 1 then
    raise exception 'RLS smoke test FAILED: user A sees another user''s contact';
  end if;
  raise notice 'RLS smoke test passed';
end $$;

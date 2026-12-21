-- Two synthetic users. User B must not see any of user A's rows,
-- through the tables or through the helper views.
\set ON_ERROR_STOP on

insert into auth.users (id) values
  ('00000000-0000-0000-0000-00000000000a'),
  ('00000000-0000-0000-0000-00000000000b');

insert into contacts (id, user_id, full_name) values
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'Contact of A');
insert into events (contact_id, event_type, event_date)
  values ('10000000-0000-0000-0000-00000000000a', 'BIRTHDAY', current_date + 10);
insert into message_queue (contact_id, generated_content, status)
  values ('10000000-0000-0000-0000-00000000000a', 'Draft for A', 'WAITING_FOR_REVIEW');

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);

create temp table leaks as
  select 'contacts' as source, count(*) as n from contacts
  union all select 'events', count(*) from events
  union all select 'message_queue', count(*) from message_queue
  union all select 'upcoming_events_with_contacts', count(*) from upcoming_events_with_contacts
  union all select 'pending_review_messages', count(*) from pending_review_messages
  union all select 'contact_health_dashboard', count(*) from contact_health_dashboard;

select source, n as rows_visible_to_user_b from leaks order by source;

do $$
declare total int;
begin
  select sum(n) into total from leaks;
  if total > 0 then
    raise exception 'RLS smoke test FAILED: user B can see % of user A''s rows', total;
  end if;
  raise notice 'RLS smoke test passed: user B sees none of user A''s rows';
end $$;

-- Sanity check: user A sees their own rows.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
do $$
begin
  if (select count(*) from pending_review_messages) <> 1 then
    raise exception 'RLS smoke test FAILED: user A cannot see their own draft';
  end if;
end $$;

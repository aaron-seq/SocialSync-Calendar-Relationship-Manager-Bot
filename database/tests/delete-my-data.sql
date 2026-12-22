-- delete_my_data() must remove every row the caller owns, in every table, and
-- nothing else. The table list comes from the catalog: a new table fails this
-- test until pg_temp.seed() fills it and delete_my_data() empties it.
-- Runs in one transaction that is rolled back, so it leaves nothing behind.
\set ON_ERROR_STOP on
begin;

-- A synthetic user with rows in every table.
create function pg_temp.seed(owner uuid) returns void language plpgsql as $$
declare
  new_contact uuid;
  new_event uuid;
  new_draft uuid;
begin
  insert into auth.users (id) values (owner);
  insert into public.contacts (user_id, full_name)
    values (owner, 'Synthetic contact') returning id into new_contact;
  insert into public.events (contact_id, event_type, event_date)
    values (new_contact, 'BIRTHDAY', current_date + 10) returning id into new_event;
  insert into public.message_queue (contact_id, event_id, generated_content, status)
    values (new_contact, new_event, 'Synthetic draft', 'SENT') returning id into new_draft;
  insert into public.interaction_logs (contact_id, interaction_type, message_queue_id)
    values (new_contact, 'MESSAGE_SENT', new_draft);
  insert into public.user_assets (user_id, asset_name, asset_value)
    values (owner, 'Synthetic asset', 'value');
  insert into public.user_preferences (user_id) values (owner);
end $$;

-- Every row of every public table, whoever owns it: {"contacts": [...], ...}.
create function pg_temp.snapshot() returns jsonb language plpgsql as $$
declare
  t text;
  content jsonb;
  result jsonb := '{}';
begin
  for t in
    select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p')
  loop
    execute format(
      'select coalesce(jsonb_agg(to_jsonb(x) order by to_jsonb(x)::text), ''[]'') from public.%I x', t
    ) into content;
    result := result || jsonb_build_object(t, content);
  end loop;
  return result;
end $$;

create function pg_temp.expect_rows_in_every_table(before jsonb, after jsonb)
returns void language plpgsql as $$
declare t text;
begin
  for t in select jsonb_object_keys(after) loop
    if jsonb_array_length(after -> t) <= jsonb_array_length(before -> t) then
      raise exception 'delete_my_data test FAILED: no test rows in table %. Add them to pg_temp.seed()', t;
    end if;
  end loop;
end $$;

create function pg_temp.expect_same(before jsonb, after jsonb, what text)
returns void language plpgsql as $$
declare t text;
begin
  for t in select jsonb_object_keys(after) loop
    if before -> t is distinct from after -> t then
      raise exception 'delete_my_data test FAILED: %: table % differs', what, t;
    end if;
  end loop;
end $$;

-- Calls the function as an API role. Returns 'ok', or the SQLSTATE it raised.
create function pg_temp.call_as(api_role text, caller uuid) returns text language plpgsql as $$
declare answer uuid;
begin
  perform set_config('request.jwt.claim.sub', coalesce(caller::text, ''), true);
  perform set_config('role', api_role, true);
  answer := public.delete_my_data();
  perform set_config('role', 'none', true);
  if answer is distinct from caller then
    return 'the wrong id';
  end if;
  return 'ok';
exception when others then
  return sqlstate;
end $$;

create function public.refuse_delete_for_test() returns trigger language plpgsql as $$
begin
  raise exception 'refused by the test' using errcode = 'P0T01';
end $$;

do $$
declare
  user_a constant uuid := '00000000-0000-0000-0000-0000000000d1';
  user_b constant uuid := '00000000-0000-0000-0000-0000000000d2';
  start jsonb;
  without_a jsonb;
  with_a jsonb;
  outcome text;
  t text;
  fn record;
begin
  select prosecdef, pronargs, proconfig, oid into strict fn
    from pg_proc where proname = 'delete_my_data' and pronamespace = 'public'::regnamespace;
  if fn.prosecdef then
    raise exception 'delete_my_data test FAILED: it is security definer';
  end if;
  if fn.pronargs <> 0 then
    raise exception 'delete_my_data test FAILED: it takes arguments';
  end if;
  if not coalesce('search_path=""' = any(fn.proconfig), false) then
    raise exception 'delete_my_data test FAILED: its search_path is not fixed to empty';
  end if;
  if has_function_privilege('anon', fn.oid, 'execute')
    or not has_function_privilege('authenticated', fn.oid, 'execute') then
    raise exception 'delete_my_data test FAILED: only authenticated may execute it';
  end if;

  start := pg_temp.snapshot();
  perform pg_temp.seed(user_b);
  without_a := pg_temp.snapshot();
  perform pg_temp.expect_rows_in_every_table(start, without_a);
  perform pg_temp.seed(user_a);
  with_a := pg_temp.snapshot();
  perform pg_temp.expect_rows_in_every_table(without_a, with_a);

  -- No session: an error, and nothing deleted.
  outcome := pg_temp.call_as('authenticated', null);
  if outcome <> '28000' then
    raise exception 'delete_my_data test FAILED: a caller with no session got %', outcome;
  end if;
  outcome := pg_temp.call_as('anon', null);
  if outcome <> '42501' then
    raise exception 'delete_my_data test FAILED: anon got %', outcome;
  end if;
  perform pg_temp.expect_same(with_a, pg_temp.snapshot(), 'a call without a session deleted rows');

  -- A failure in any one table leaves every table as it was.
  for t in select jsonb_object_keys(with_a) loop
    execute format(
      'create trigger refuse_delete_for_test before delete on public.%I
         for each row execute function public.refuse_delete_for_test()', t);
    outcome := pg_temp.call_as('authenticated', user_a);
    if outcome <> 'P0T01' then
      raise exception 'delete_my_data test FAILED: a refused delete in % gave %', t, outcome;
    end if;
    perform pg_temp.expect_same(with_a, pg_temp.snapshot(), 'a failed call deleted rows');
    execute format('drop trigger refuse_delete_for_test on public.%I', t);
  end loop;

  -- User A's rows go, everyone else's stay exactly as they were. Then again,
  -- because a retry after a lost answer must be safe.
  for attempt in 1..2 loop
    outcome := pg_temp.call_as('authenticated', user_a);
    if outcome <> 'ok' then
      raise exception 'delete_my_data test FAILED: call % for user A gave %', attempt, outcome;
    end if;
    perform pg_temp.expect_same(without_a, pg_temp.snapshot(), 'after deleting user A''s data');
  end loop;

  raise notice 'delete_my_data test passed';
end $$;

rollback;

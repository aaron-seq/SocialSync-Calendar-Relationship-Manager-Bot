-- Every public table must have row-level security enabled, every public view
-- must run with the caller's rights, and every public function must fix its
-- search_path and be closed to anon. Run after schema.sql alone and again
-- after the migrations, so a regression in either one fails.
\set ON_ERROR_STOP on
do $$
declare bad text;
begin
  select string_agg(c.relname, ', ') into bad
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity;
  if bad is not null then
    raise exception 'Catalog check FAILED: row-level security is off for: %', bad;
  end if;

  select string_agg(c.relname, ', ') into bad
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'v'
    and not coalesce('security_invoker=true' = any(c.reloptions), false);
  if bad is not null then
    raise exception 'Catalog check FAILED: views without security_invoker: %', bad;
  end if;

  select string_agg(p.proname, ', ') into bad
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and not exists (select 1 from pg_depend d
      where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')
    and not exists (select 1 from unnest(p.proconfig) s where s like 'search_path=%');
  if bad is not null then
    raise exception 'Catalog check FAILED: functions without a fixed search_path: %', bad;
  end if;

  -- Trigger functions cannot be called directly.
  select string_agg(p.proname, ', ') into bad
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prorettype <> 'trigger'::regtype
    and not exists (select 1 from pg_depend d
      where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')
    and has_function_privilege('anon', p.oid, 'execute');
  if bad is not null then
    raise exception 'Catalog check FAILED: functions anon can execute: %', bad;
  end if;

  select string_agg(p.proname, ', ') into bad
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prosecdef
    and not exists (select 1 from pg_depend d
      where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e');
  if bad is not null then
    raise exception 'Catalog check FAILED: security definer functions in public: %', bad;
  end if;

  select string_agg(tablename, ', ' order by tablename) into bad
  from pg_publication_tables
  where pubname = 'supabase_realtime' and schemaname = 'public';
  if bad is distinct from 'contacts, events, message_queue' then
    raise exception 'Catalog check FAILED: supabase_realtime publishes "%" instead of "contacts, events, message_queue"',
      coalesce(bad, '(none)');
  end if;
end $$;

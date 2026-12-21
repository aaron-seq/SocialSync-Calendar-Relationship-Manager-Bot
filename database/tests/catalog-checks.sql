-- Every public table must have row-level security enabled, and every public
-- view must run with the caller's rights. Run after schema.sql alone and again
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
end $$;

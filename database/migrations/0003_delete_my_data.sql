-- "Delete all my data" (Settings): deletes every row the caller owns, as one
-- transaction and with the caller's rights. Same as section 10 of schema.sql.
-- Safe to run more than once.
-- Returns the caller's id. The app clears the browser's only way into the account
-- after this call, so it needs a positive answer rather than an empty one.
create or replace function public.delete_my_data()
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Not signed in' using errcode = '28000';
  end if;
  -- Events, drafts and interaction logs go with their contact (on delete cascade).
  delete from public.contacts where user_id = auth.uid();
  delete from public.user_assets where user_id = auth.uid();
  delete from public.user_preferences where user_id = auth.uid();
  return auth.uid();
end $$;

revoke execute on function public.delete_my_data() from public, anon;
grant execute on function public.delete_my_data() to authenticated;

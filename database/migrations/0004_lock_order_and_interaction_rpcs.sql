-- For projects created from an earlier schema.sql:
-- 1. Enforce a single global lock order across all RPCs that touch contacts,
--    message_queue, and interaction_logs:
--      Rank 1: public.contacts (FOR NO KEY UPDATE per contact; ORDER BY id FOR
--              UPDATE in delete_my_data)
--      Rank 2: public.message_queue
--      Rank 3: public.interaction_logs
--    Child RPCs pre-read contact_id unlocked, lock Rank 1, and re-check
--    contact_id on every post-lock read/write.
-- 2. Cap previous_last_interaction_date saves and sibling hand-offs so a future
--    or tampered date can never move last_interaction_date forward.
-- 3. Add atomic log_interaction() and delete_interaction() RPCs so the client
--    no longer orchestrates multi-request writes.
-- 4. Drop unused public.interaction_logs from the supabase_realtime publication.
--
-- Safe to run more than once.

create or replace function public.mark_draft_sent(draft_id uuid)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_contact_id uuid;
  v_previous timestamptz;
  v_saved_previous timestamptz;
  v_now timestamptz := now();
  v_draft public.message_queue;
begin
  -- Pre-read contact_id unlocked so we can acquire locks in canonical order:
  -- contacts -> message_queue -> interaction_logs.
  select contact_id into v_contact_id
    from public.message_queue
    where id = draft_id;
  if not found then
    raise exception 'Draft is unavailable or not approved. Refresh the queue.';
  end if;

  -- Rank 1: lock the contact row first.
  select last_interaction_date into v_previous
    from public.contacts
    where id = v_contact_id
    for no key update;
  if not found then
    raise exception 'Draft is unavailable or not approved. Refresh the queue.';
  end if;

  -- Rank 2: lock and update the draft, re-checking contact_id after the lock.
  update public.message_queue
    set status = 'SENT', actual_sent_time = v_now
    where id = draft_id
      and contact_id = v_contact_id
      and status = 'APPROVED_WAITING'
    returning * into v_draft;
  if not found then
    raise exception 'Draft is unavailable or not approved. Refresh the queue.';
  end if;

  -- Never record a previous date newer than this mark; future dates are left
  -- untouched by greatest() below and must not be handed off on undo.
  v_saved_previous := case
    when v_previous <= v_now then v_previous
    else null
  end;

  -- Rank 3: insert the linked interaction log.
  insert into public.interaction_logs
    (contact_id, interaction_type, platform, interaction_date, message_queue_id, previous_last_interaction_date)
    values (v_draft.contact_id, 'MESSAGE_SENT', v_draft.platform_used, v_now, v_draft.id, v_saved_previous);

  update public.contacts
    set last_interaction_date = greatest(last_interaction_date, v_now)
    where id = v_draft.contact_id;
  return draft_id;
end;
$$;

create or replace function public.undo_mark_draft_sent(draft_id uuid)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_contact_id uuid;
  v_entry public.interaction_logs;
  v_handoff timestamptz;
begin
  -- Pre-read contact_id unlocked so we can acquire locks in canonical order:
  -- contacts -> message_queue -> interaction_logs.
  select contact_id into v_contact_id
    from public.message_queue
    where id = draft_id;
  if not found then
    raise exception 'Draft is unavailable or not marked as sent. Refresh the queue.';
  end if;

  -- Rank 1: lock the contact row first.
  perform 1
    from public.contacts
    where id = v_contact_id
    for no key update;
  if not found then
    raise exception 'Draft is unavailable or not marked as sent. Refresh the queue.';
  end if;

  -- Rank 2: lock and revert the draft, re-checking contact_id after the lock.
  update public.message_queue
    set status = 'APPROVED_WAITING', actual_sent_time = null
    where id = draft_id
      and contact_id = v_contact_id
      and status = 'SENT';
  if not found then
    raise exception 'Draft is unavailable or not marked as sent. Refresh the queue.';
  end if;

  -- Rank 3: delete the linked interaction log, re-checking contact_id.
  delete from public.interaction_logs
    where message_queue_id = draft_id
      and contact_id = v_contact_id
    returning * into v_entry;
  if not found then
    raise exception 'The contact log for this draft was already deleted, so there is nothing to undo.';
  end if;

  -- Cap hand-off so a tampered or future saved date never propagates forward.
  v_handoff := case
    when v_entry.previous_last_interaction_date <= v_entry.interaction_date
      then v_entry.previous_last_interaction_date
    else null
  end;

  -- Only take back what the mark did: if the date is no longer the one it set
  -- (another touchpoint or a manual change), leave it. Never moves it forward.
  update public.contacts
    set last_interaction_date = (
      select max(earlier) from (
        select v_handoff
        union all
        select interaction_date from public.interaction_logs
          where contact_id = v_entry.contact_id and interaction_type <> 'NOTE'
      ) as dates(earlier)
      where earlier <= v_entry.interaction_date
    )
    where id = v_entry.contact_id and last_interaction_date = v_entry.interaction_date;

  -- A later mark may have saved the date this one set; hand it the capped older date.
  update public.interaction_logs
    set previous_last_interaction_date = v_handoff
    where contact_id = v_entry.contact_id
      and previous_last_interaction_date = v_entry.interaction_date;
  return draft_id;
end;
$$;

create or replace function public.log_interaction(
  p_contact_id uuid,
  p_interaction_type text,
  p_platform text default null,
  p_summary text default null,
  p_interaction_date timestamptz default null
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_now timestamptz := now();
  v_date timestamptz := coalesce(p_interaction_date, v_now);
  v_previous timestamptz;
  v_saved_previous timestamptz;
  v_log public.interaction_logs;
begin
  if auth.uid() is null then
    raise exception 'Not signed in' using errcode = '28000';
  end if;

  if not isfinite(v_date) or v_date > v_now + interval '5 minutes' then
    raise exception 'Interaction date must be a valid date no more than 5 minutes in the future.'
      using errcode = '22023';
  end if;

  -- Rank 1: lock the contact row first.
  select last_interaction_date into v_previous
    from public.contacts
    where id = p_contact_id
    for no key update;
  if not found then
    raise exception 'Contact not found' using errcode = 'P0002';
  end if;

  if p_interaction_type <> 'NOTE' then
    v_saved_previous := case
      when v_previous <= v_date then v_previous
      else null
    end;
  end if;

  -- Rank 3: insert the interaction log.
  insert into public.interaction_logs
    (contact_id, interaction_type, platform, summary, interaction_date, previous_last_interaction_date)
    values (
      p_contact_id,
      p_interaction_type,
      p_platform,
      nullif(btrim(p_summary), ''),
      v_date,
      v_saved_previous
    )
    returning * into v_log;

  if p_interaction_type <> 'NOTE' then
    update public.contacts
      set last_interaction_date = greatest(last_interaction_date, v_date)
      where id = p_contact_id;
  end if;

  return to_jsonb(v_log);
end;
$$;

create or replace function public.delete_interaction(p_log_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_contact_id uuid;
  v_entry public.interaction_logs;
  v_handoff timestamptz;
begin
  if auth.uid() is null then
    raise exception 'Not signed in' using errcode = '28000';
  end if;

  -- Pre-read contact_id unlocked so we can acquire locks in canonical order:
  -- contacts -> interaction_logs.
  select contact_id into v_contact_id
    from public.interaction_logs
    where id = p_log_id;
  if not found then
    raise exception 'Interaction not found' using errcode = 'P0002';
  end if;

  -- Rank 1: lock the contact row first.
  perform 1
    from public.contacts
    where id = v_contact_id
    for no key update;
  if not found then
    raise exception 'Interaction not found' using errcode = 'P0002';
  end if;

  -- Rank 3: delete the log, re-checking contact_id after the lock.
  delete from public.interaction_logs
    where id = p_log_id
      and contact_id = v_contact_id
    returning * into v_entry;
  if not found then
    raise exception 'Interaction not found' using errcode = 'P0002';
  end if;

  if v_entry.interaction_type <> 'NOTE' then
    -- Cap hand-off so a tampered or future saved date never propagates forward.
    v_handoff := case
      when v_entry.previous_last_interaction_date <= v_entry.interaction_date
        then v_entry.previous_last_interaction_date
      else null
    end;

    update public.contacts
      set last_interaction_date = (
        select max(earlier) from (
          select v_handoff
          union all
          select interaction_date from public.interaction_logs
            where contact_id = v_entry.contact_id and interaction_type <> 'NOTE'
        ) as dates(earlier)
        where earlier <= v_entry.interaction_date
      )
      where id = v_entry.contact_id and last_interaction_date = v_entry.interaction_date;

    update public.interaction_logs
      set previous_last_interaction_date = v_handoff
      where contact_id = v_entry.contact_id
        and previous_last_interaction_date = v_entry.interaction_date;
  end if;

  return jsonb_build_object(
    'id', v_entry.id,
    'contact_id', v_entry.contact_id,
    'interaction_date', v_entry.interaction_date
  );
end;
$$;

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
  -- Rank 1: lock contacts in id order before cascading deletes so concurrent
  -- per-contact RPCs follow the same global lock order.
  perform 1
    from public.contacts
    where user_id = auth.uid()
    order by id
    for update;
  -- Events, drafts and interaction logs go with their contact (on delete cascade).
  delete from public.contacts where user_id = auth.uid();
  delete from public.user_assets where user_id = auth.uid();
  delete from public.user_preferences where user_id = auth.uid();
  return auth.uid();
end $$;

-- Supabase grants execute on new functions to anon directly, Postgres to public.
revoke execute on function
  public.mark_draft_sent(uuid),
  public.undo_mark_draft_sent(uuid),
  public.log_interaction(uuid, text, text, text, timestamptz),
  public.delete_interaction(uuid),
  public.delete_my_data()
from public, anon;

grant execute on function
  public.mark_draft_sent(uuid),
  public.undo_mark_draft_sent(uuid),
  public.log_interaction(uuid, text, text, text, timestamptz),
  public.delete_interaction(uuid),
  public.delete_my_data()
to authenticated;

-- Drop unused interaction_logs from supabase_realtime (no subscriber in the app).
do $$
begin
  if exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'interaction_logs'
  ) then
    alter publication supabase_realtime drop table public.interaction_logs;
  end if;
end $$;

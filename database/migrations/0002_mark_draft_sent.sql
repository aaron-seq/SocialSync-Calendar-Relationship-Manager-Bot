-- For projects created from an earlier schema.sql: "Mark as sent" for approved
-- drafts (docs/adr/0002-sent-means-the-user-sent-it.md), stricter link checks
-- in two policies, a fixed search_path on the trigger function and correct
-- counts in contact_health_dashboard. Safe to run more than once.

-- The draft a MESSAGE_SENT log came from, and what undo needs to put back.
alter table interaction_logs
  add column if not exists message_queue_id uuid references message_queue on delete set null,
  add column if not exists previous_last_interaction_date timestamptz;
create unique index if not exists idx_interaction_logs_message_queue
  on interaction_logs(message_queue_id) where message_queue_id is not null;

alter function update_updated_at_column() set search_path = '';

alter policy "Users can manage own interaction logs" on interaction_logs
  with check (
    contact_id in (
      select id from contacts where user_id = auth.uid()
    )
    and (message_queue_id is null or exists (
      select 1 from message_queue mq
      where mq.id = interaction_logs.message_queue_id
        and mq.contact_id = interaction_logs.contact_id
    ))
  );

alter policy "Users can manage own message queue" on message_queue
  with check (
    contact_id in (
      select id from contacts where user_id = auth.uid()
    )
    and (event_id is null or exists (
      select 1 from events e
      where e.id = message_queue.event_id
        and e.contact_id = message_queue.contact_id
    ))
  );

create or replace function mark_draft_sent(draft_id uuid)
returns uuid
language plpgsql security invoker set search_path = ''
as $$
declare
  draft public.message_queue;
  previous timestamptz;
begin
  -- The status filter and the row lock let only one of two concurrent calls through.
  update public.message_queue
    set status = 'SENT', actual_sent_time = now()
    where id = draft_id and status = 'APPROVED_WAITING'
    returning * into draft;
  if not found then
    raise exception 'Draft is unavailable or not approved. Refresh the queue.';
  end if;

  select last_interaction_date into strict previous
    from public.contacts where id = draft.contact_id for update;

  insert into public.interaction_logs
    (contact_id, interaction_type, platform, interaction_date, message_queue_id, previous_last_interaction_date)
    values (draft.contact_id, 'MESSAGE_SENT', draft.platform_used, now(), draft.id, previous);

  update public.contacts
    set last_interaction_date = greatest(last_interaction_date, now())
    where id = draft.contact_id;
  return draft_id;
end;
$$;

create or replace function undo_mark_draft_sent(draft_id uuid)
returns uuid
language plpgsql security invoker set search_path = ''
as $$
declare
  entry public.interaction_logs;
begin
  update public.message_queue
    set status = 'APPROVED_WAITING', actual_sent_time = null
    where id = draft_id and status = 'SENT';
  if not found then
    raise exception 'Draft is unavailable or not marked as sent. Refresh the queue.';
  end if;

  delete from public.interaction_logs
    where message_queue_id = draft_id
    returning * into entry;
  if not found then
    raise exception 'The contact log for this draft was already deleted, so there is nothing to undo.';
  end if;

  -- Only take back what the mark did: if the date is no longer the one it set
  -- (another touchpoint or a manual change), leave it. Never moves it forward.
  update public.contacts
    set last_interaction_date = (
      select max(earlier) from (
        select entry.previous_last_interaction_date
        union all
        select interaction_date from public.interaction_logs
          where contact_id = entry.contact_id and interaction_type <> 'NOTE'
      ) as dates(earlier)
      where earlier <= entry.interaction_date
    )
    where id = entry.contact_id and last_interaction_date = entry.interaction_date;

  -- A later mark may have saved the date this one set; hand it the older date.
  update public.interaction_logs
    set previous_last_interaction_date = entry.previous_last_interaction_date
    where contact_id = entry.contact_id
      and previous_last_interaction_date = entry.interaction_date;
  return draft_id;
end;
$$;

-- Supabase grants execute on new functions to anon directly, Postgres to public.
revoke execute on function mark_draft_sent(uuid), undo_mark_draft_sent(uuid) from public, anon;
grant execute on function mark_draft_sent(uuid), undo_mark_draft_sent(uuid) to authenticated;

-- Joining events and drafts multiplies the rows, so count each one once.
create or replace view contact_health_dashboard
  with (security_invoker = true) as
select 
  c.id,
  c.full_name,
  c.nickname,
  c.avatar_url,
  c.relation_type,
  c.intimacy_level,
  c.health_score,
  c.ghosting_risk_score,
  c.last_interaction_date,
  extract(day from now() - c.last_interaction_date) as days_since_last_interaction,
  count(distinct e.id) as upcoming_events_count,
  count(distinct mq.id) filter (where mq.status = 'WAITING_FOR_REVIEW') as pending_messages
from contacts c
left join events e on c.id = e.contact_id and e.event_date >= current_date
left join message_queue mq on c.id = mq.contact_id
group by c.id;

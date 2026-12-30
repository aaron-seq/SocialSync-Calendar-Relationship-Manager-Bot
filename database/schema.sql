-- ============================================================
-- SocialSync: Calendar Relationship Manager Bot
-- PostgreSQL Schema for Supabase
-- ============================================================
-- This schema implements a hierarchical automation policy:
-- Event Override > Contact Default > Significance Level
-- ============================================================

-- Enable UUID extension
create extension if not exists "uuid-ossp";

-- ============================================================
-- 1. CONTACTS TABLE
-- ============================================================
-- The core relationship table storing contact info and 
-- automation defaults (the "General Rule" for this person)
-- ============================================================

create table contacts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users not null,
  
  -- Basic Information
  full_name text not null,
  nickname text,
  avatar_url text,
  
  -- Relationship Classification
  relation_type text check (relation_type in (
    'FAMILY', 
    'FRIEND', 
    'PARTNER', 
    'WORK', 
    'NETWORK'
  )),
  
  -- 10 = Soulmate, 1 = Acquaintance
  intimacy_level int check (intimacy_level between 1 and 10) default 5,
  
  -- Contact Channels
  phone_number text,           -- E.164 format for WhatsApp
  instagram_handle text,
  email text,
  
  -- AUTOMATION DEFAULTS: The "General Rule" for this person
  default_channel text check (default_channel in (
    'WHATSAPP', 
    'INSTAGRAM', 
    'EMAIL',
    'SMS'
  )) default 'WHATSAPP',
  
  -- Approval policy. The names say "send", but nothing is sent: they decide
  -- whether a draft skips review (docs/automation_policy.md).
  -- ALWAYS_REVIEW: Always require human approval
  -- AUTO_SEND_LOW_RISK: Approve drafts for LOW/MEDIUM significance events
  -- ALWAYS_AUTO_SEND: Approve every draft (trusted contacts)
  default_auto_policy text check (default_auto_policy in (
    'ALWAYS_REVIEW', 
    'AUTO_SEND_LOW_RISK', 
    'ALWAYS_AUTO_SEND'
  )) default 'ALWAYS_REVIEW',
  
  -- Relationship Health Metrics (calculated by AI)
  health_score int check (health_score between 0 and 100) default 50,
  last_interaction_date timestamptz,
  ghosting_risk_score float check (ghosting_risk_score between 0 and 1) default 0,
  
  -- Metadata
  notes text,
  tags text[],
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- Index for efficient user queries
create index idx_contacts_user_id on contacts(user_id);
create index idx_contacts_health_score on contacts(health_score);

-- ============================================================
-- 2. EVENTS TABLE
-- ============================================================
-- Event triggers (birthdays, anniversaries, promotions)
-- with specific automation overrides
-- ============================================================

create table events (
  id uuid primary key default gen_random_uuid(),
  contact_id uuid references contacts on delete cascade not null,
  
  -- Event Details
  event_type text not null check (event_type in (
    'BIRTHDAY',
    'ANNIVERSARY', 
    'PROMOTION',
    'WEDDING',
    'GRADUATION',
    'NEW_JOB',
    'NEW_BABY',
    'HOUSE_WARMING',
    'NAME_DAY',
    'CUSTOM'
  )),
  event_name text,                    -- Custom event name
  event_date date not null,           -- Next occurrence date
  original_year int,                  -- Original year (for age calculation)
  
  -- Recurrence
  recurrence_rule text check (recurrence_rule in (
    'YEARLY', 
    'MONTHLY',
    'WEEKLY',
    'ONCE'
  )) default 'YEARLY',
  
  -- Significance determines fallback behavior
  -- HIGH = Marriage, Promotion (too risky to botch)
  -- MEDIUM = Birthday, Anniversary
  -- LOW = Name Day, casual events
  significance_level text check (significance_level in (
    'LOW', 
    'MEDIUM', 
    'HIGH'
  )) default 'MEDIUM',
  
  -- SPECIFIC OVERRIDE: Does this event need review?
  -- FORCE_REVIEW: Always require approval for this event
  -- FORCE_AUTO: Always approve drafts for this event
  -- USE_CONTACT_DEFAULT: Inherit from contact's policy
  automation_override text check (automation_override in (
    'FORCE_REVIEW', 
    'FORCE_AUTO', 
    'USE_CONTACT_DEFAULT'
  )) default 'USE_CONTACT_DEFAULT',
  
  -- Reminder Settings
  reminder_days_before int[] default array[1, 7],
  
  -- Metadata
  notes text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- Index for efficient date queries
create index idx_events_contact_id on events(contact_id);
create index idx_events_date on events(event_date);
create index idx_events_type on events(event_type);

-- ============================================================
-- 3. INTERACTION LOGS TABLE
-- ============================================================
-- Memory for Context Engineering - the AI uses this to
-- personalize messages based on conversation history
-- ============================================================

create table interaction_logs (
  id uuid primary key default gen_random_uuid(),
  contact_id uuid references contacts on delete cascade not null,
  
  -- Interaction Details
  interaction_type text not null check (interaction_type in (
    'MESSAGE_SENT',
    'MESSAGE_RECEIVED',
    'CALL',
    'VIDEO_CALL',
    'MEETING',
    'GIFT_SENT',
    'GIFT_RECEIVED',
    'NOTE'
  )),
  
  -- Content Summary (for AI context)
  summary text,                       -- "Discussed marathon training, stressed about knee"
  topics text[],                      -- ['fitness', 'health', 'running']
  
  -- Sentiment Analysis (populated by AI)
  sentiment_score float check (sentiment_score between -1 and 1),
  emotional_tone text,                -- 'happy', 'stressed', 'excited', 'neutral'
  
  -- Channel Used
  platform text check (platform in (
    'WHATSAPP',
    'INSTAGRAM', 
    'EMAIL',
    'SMS',
    'IN_PERSON',
    'PHONE',
    'VIDEO'
  )),
  
  -- Timestamps
  interaction_date timestamptz default now(),
  created_at timestamptz default now()
);

-- Index for context retrieval
create index idx_interaction_logs_contact on interaction_logs(contact_id);
create index idx_interaction_logs_date on interaction_logs(interaction_date desc);

-- ============================================================
-- 4. MESSAGE QUEUE TABLE
-- ============================================================
-- The Bot's Workspace - drafts, approvals, and send status
-- ============================================================

create table message_queue (
  id uuid primary key default gen_random_uuid(),
  event_id uuid references events on delete set null,
  contact_id uuid references contacts on delete cascade not null,
  
  -- AI Generated Content
  generated_content text,
  generated_gif_query text,           -- Search query for GIF selection
  generated_gif_url text,             -- Selected GIF URL
  ai_rationale text,                  -- Why the bot chose this draft
  ai_model_used text,                 -- 'claude-4', 'gpt-4', etc.
  
  -- Alternative Drafts (for user selection)
  alternative_drafts jsonb,           -- [{content: "...", rationale: "..."}]
  
  -- Status Workflow
  -- PENDING_GENERATION: Waiting for AI to generate draft
  -- WAITING_FOR_REVIEW: Needs human approval
  -- APPROVED_WAITING: Approved, waiting for scheduled time
  -- SENT: The user confirmed they sent it themselves. The app has no sender,
  --   so it never sets this on its own (docs/adr/0002-sent-means-the-user-sent-it.md)
  -- FAILED: Send attempt failed
  -- CANCELLED: User cancelled
  status text check (status in (
    'PENDING_GENERATION',
    'WAITING_FOR_REVIEW', 
    'APPROVED_WAITING', 
    'SENT', 
    'FAILED',
    'CANCELLED'
  )) default 'PENDING_GENERATION',
  
  -- Scheduling
  scheduled_send_time timestamptz,
  actual_sent_time timestamptz,
  
  -- Platform & Delivery
  platform_used text check (platform_used in (
    'WHATSAPP',
    'INSTAGRAM',
    'EMAIL',
    'SMS'
  )),
  delivery_status text,               -- Platform-specific delivery status
  error_message text,                 -- If failed, why
  
  -- User Edits
  user_edited boolean default false,
  edited_content text,                -- User's modified version
  
  -- Metadata
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- Index for queue management
create index idx_message_queue_status on message_queue(status);
create index idx_message_queue_scheduled on message_queue(scheduled_send_time);
create index idx_message_queue_contact on message_queue(contact_id);

-- Links a MESSAGE_SENT log to the draft it came from (see mark_draft_sent).
-- Added here because interaction_logs is created before message_queue.
alter table interaction_logs
  add column message_queue_id uuid references message_queue on delete set null,
  -- The contact's last_interaction_date before the mark, for undo
  add column previous_last_interaction_date timestamptz;

-- A draft logs at most one interaction
create unique index idx_interaction_logs_message_queue
  on interaction_logs(message_queue_id) where message_queue_id is not null;

-- ============================================================
-- 5. USER ASSETS TABLE
-- ============================================================
-- Context injection data - links, templates, preferences
-- ============================================================

create table user_assets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users not null,
  
  -- Asset Type
  asset_type text check (asset_type in (
    'CALENDLY_LINK',
    'PORTFOLIO_URL',
    'ZOOM_LINK',
    'LINKEDIN_URL',
    'SIGNATURE',
    'TEMPLATE',
    'CUSTOM'
  )),
  
  -- Asset Content
  asset_name text not null,
  asset_value text not null,
  description text,
  
  -- Usage Context
  use_in_messages boolean default true,
  
  -- Metadata
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create index idx_user_assets_user on user_assets(user_id);
create index idx_user_assets_type on user_assets(asset_type);

-- ============================================================
-- 6. USER PREFERENCES TABLE
-- ============================================================
-- Global user settings and AI behavior configuration
-- ============================================================

create table user_preferences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users unique not null,
  
  -- General Settings
  timezone text default 'UTC',
  default_send_time time default '09:00:00',
  preferred_language text default 'en',
  
  -- AI Behavior
  ai_personality text check (ai_personality in (
    'FORMAL',
    'CASUAL', 
    'FRIENDLY',
    'PROFESSIONAL'
  )) default 'FRIENDLY',
  include_emojis boolean default true,
  include_gifs boolean default true,
  max_message_length int default 500,
  
  -- Notification Preferences
  notification_channel text check (notification_channel in (
    'TELEGRAM',
    'EMAIL',
    'PUSH',
    'SMS'
  )) default 'TELEGRAM',
  notify_on_review_needed boolean default true,
  notify_on_send_success boolean default false,
  notify_on_send_failure boolean default true,
  
  -- Metadata
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- ============================================================
-- 7. TRIGGER FUNCTIONS
-- ============================================================

-- Auto-update updated_at timestamp
create or replace function update_updated_at_column()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql set search_path = '';

-- Apply to all tables with updated_at
create trigger update_contacts_updated_at
  before update on contacts
  for each row execute function update_updated_at_column();

create trigger update_events_updated_at
  before update on events
  for each row execute function update_updated_at_column();

create trigger update_message_queue_updated_at
  before update on message_queue
  for each row execute function update_updated_at_column();

create trigger update_user_assets_updated_at
  before update on user_assets
  for each row execute function update_updated_at_column();

create trigger update_user_preferences_updated_at
  before update on user_preferences
  for each row execute function update_updated_at_column();

-- "Mark as sent": the user confirms they sent an approved draft themselves.
-- One transaction: draft to SENT, one linked log, last-contact date forward.
-- All RPCs below run with the caller's rights, so the policies below apply, and
-- lock in canonical order: contacts (Rank 1) -> message_queue (Rank 2) ->
-- interaction_logs (Rank 3).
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

-- Supabase grants execute on new functions to anon directly, Postgres to public.
revoke execute on function
  public.mark_draft_sent(uuid),
  public.undo_mark_draft_sent(uuid),
  public.log_interaction(uuid, text, text, text, timestamptz),
  public.delete_interaction(uuid)
from public, anon;
grant execute on function
  public.mark_draft_sent(uuid),
  public.undo_mark_draft_sent(uuid),
  public.log_interaction(uuid, text, text, text, timestamptz),
  public.delete_interaction(uuid)
to authenticated;

-- ============================================================
-- 8. ROW LEVEL SECURITY (RLS)
-- ============================================================
-- Ensure users can only access their own data
-- ============================================================

alter table contacts enable row level security;
alter table events enable row level security;
alter table interaction_logs enable row level security;
alter table message_queue enable row level security;
alter table user_assets enable row level security;
alter table user_preferences enable row level security;

-- Contacts: Users can only see their own contacts
create policy "Users can view own contacts"
  on contacts for select
  using (auth.uid() = user_id);

create policy "Users can insert own contacts"
  on contacts for insert
  with check (auth.uid() = user_id);

create policy "Users can update own contacts"
  on contacts for update
  using (auth.uid() = user_id);

create policy "Users can delete own contacts"
  on contacts for delete
  using (auth.uid() = user_id);

-- Events: Users can access events for their contacts
create policy "Users can view events for own contacts"
  on events for select
  using (
    contact_id in (
      select id from contacts where user_id = auth.uid()
    )
  );

create policy "Users can insert events for own contacts"
  on events for insert
  with check (
    contact_id in (
      select id from contacts where user_id = auth.uid()
    )
  );

create policy "Users can update events for own contacts"
  on events for update
  using (
    contact_id in (
      select id from contacts where user_id = auth.uid()
    )
  );

create policy "Users can delete events for own contacts"
  on events for delete
  using (
    contact_id in (
      select id from contacts where user_id = auth.uid()
    )
  );

-- Interaction Logs: Same pattern, and a linked draft must belong to the same contact
create policy "Users can manage own interaction logs"
  on interaction_logs for all
  using (
    contact_id in (
      select id from contacts where user_id = auth.uid()
    )
  )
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

-- Message Queue: Same pattern, and a linked event must belong to the same contact
create policy "Users can manage own message queue"
  on message_queue for all
  using (
    contact_id in (
      select id from contacts where user_id = auth.uid()
    )
  )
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

-- User Assets: Direct user ownership
create policy "Users can manage own assets"
  on user_assets for all
  using (auth.uid() = user_id);

-- User Preferences: Direct user ownership
create policy "Users can manage own preferences"
  on user_preferences for all
  using (auth.uid() = user_id);

-- ============================================================
-- 9. HELPER VIEWS
-- ============================================================
-- security_invoker = true runs each view with the caller's rights, so the
-- row-level security policies above apply to view queries too.

-- Upcoming events with contact info
create view upcoming_events_with_contacts
  with (security_invoker = true) as
select 
  e.*,
  c.full_name as contact_name,
  c.nickname as contact_nickname,
  c.avatar_url as contact_avatar,
  c.default_auto_policy,
  c.health_score,
  c.intimacy_level
from events e
join contacts c on e.contact_id = c.id
where e.event_date >= current_date
order by e.event_date asc;

-- Messages pending review
create view pending_review_messages
  with (security_invoker = true) as
select 
  mq.*,
  c.full_name as contact_name,
  c.avatar_url as contact_avatar,
  e.event_type,
  e.event_name
from message_queue mq
join contacts c on mq.contact_id = c.id
left join events e on mq.event_id = e.id
where mq.status = 'WAITING_FOR_REVIEW'
order by mq.scheduled_send_time asc;

-- Contact health dashboard
-- Joining events and drafts multiplies the rows, so count each one once.
create view contact_health_dashboard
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

-- =============================================================================
-- 10. REALTIME
-- =============================================================================
-- The blocs subscribe via useRealtime, but Supabase only streams changes for
-- tables in the supabase_realtime publication. Without this, subscriptions
-- connect and never receive an event, so open tabs and other devices go stale.
-- For INSERT and UPDATE, subscribers only receive rows their policies allow.
-- Supabase documents that RLS is not applied to DELETE events.
-- interaction_logs has no Realtime subscriber in the app, so it is excluded.

do $$
declare
  t text;
begin
  foreach t in array array['contacts', 'events', 'message_queue']
  loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table %I', t);
    end if;
  end loop;
end $$;

-- Replica identity full adds the old row to UPDATE and DELETE changes. Supabase
-- documents that, with RLS enabled, the old record still carries only the
-- primary key, so onDelete handlers must not rely on other columns.
alter table contacts replica identity full;
alter table events replica identity full;
alter table message_queue replica identity full;

-- =============================================================================
-- 11. DELETE ALL MY DATA
-- =============================================================================
-- Deletes every row the caller owns, as one transaction: any error leaves all
-- of it in place. It runs with the caller's rights, so the row-level security
-- policies above apply as well. The sign-in record in auth.users stays.
-- A new table with user data must be covered here;
-- database/tests/delete-my-data.sql fails until it is.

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

revoke execute on function public.delete_my_data() from public, anon;
grant execute on function public.delete_my_data() to authenticated;

-- =============================================================================
-- 12. TABLE ACCESS
-- =============================================================================
-- Projects made since 30 May 2026 give the API roles no access to new tables:
-- https://supabase.com/changelog/45329-breaking-change-tables-not-exposed-to-data-and-graphql-api-automatically
-- This lets signed-in users reach the tables; the policies above still decide
-- which rows. Anonymous sign-ins count as signed in. The anon role, a caller with
-- no session, gets nothing. A new table that the app uses must be added here.
grant select, insert, update, delete
  on contacts, events, interaction_logs, message_queue, user_assets, user_preferences
  to authenticated;

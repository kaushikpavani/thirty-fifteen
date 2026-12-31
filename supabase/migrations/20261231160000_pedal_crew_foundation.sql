-- Pedal Crew — Phase 0 foundation schema on fcunibywhitwynpfxvuu.
-- Coexists safely with existing 30/15 Coach tables (profiles, devices,
-- workout_sessions, app_events, app_feedback, connections, imported_activities).
-- Never renames or drops any 30/15 column or policy.
-- All Pedal Crew tables enforce ENABLE + FORCE ROW LEVEL SECURITY scoped to auth.uid().

-- ============================================================================
-- 1. rider_profiles (1:1 companion to auth.users & 30/15 profiles)
-- ============================================================================
create table if not exists public.rider_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text,
  display_name text,
  city text,
  timezone text not null default 'America/Los_Angeles',
  unit_system text not null default 'imperial' check (unit_system in ('imperial', 'metric')),
  segment text not null default 'enthusiast' check (segment in ('beginner', 'enthusiast', 'racer', 'pro', 'co_pilot')),
  philosophy text not null default 'polarized' check (philosophy in ('polarized', 'pyramidal', 'sweet_spot', 'time_crunched', 'co_pilot')),
  involvement text not null default 'week_by_week' check (involvement in ('week_by_week', 'gentle_pings', 'weekends_only')),
  ftp_w integer check (ftp_w is null or ftp_w between 50 and 650),
  max_hr_bpm smallint check (max_hr_bpm is null or max_hr_bpm between 100 and 230),
  resting_hr_bpm smallint check (resting_hr_bpm is null or resting_hr_bpm between 28 and 120),
  lthr_bpm smallint check (lthr_bpm is null or lthr_bpm between 90 and 220),
  weight_kg numeric(5,2) check (weight_kg is null or weight_kg between 30 and 250),
  weekly_hours_target numeric(4,1) check (weekly_hours_target is null or weekly_hours_target between 0.5 and 40),
  availability jsonb not null default '{}'::jsonb,
  gear jsonb not null default '{}'::jsonb,
  my_clubs text[] not null default '{}',
  verified_email_aliases text[] not null default '{}',
  onboarding_completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.rider_profiles enable row level security;
alter table public.rider_profiles force row level security;

drop policy if exists rider_profiles_owner_all on public.rider_profiles;
create policy rider_profiles_owner_all on public.rider_profiles
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- ============================================================================
-- 2. activities (channel-flag-first; power is always optional)
-- ============================================================================
create table if not exists public.activities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  source text not null default 'manual' check (source in ('manual', 'thirty_fifteen', 'intervals_icu', 'garmin', 'email_reply')),
  source_record_id text,
  dedup_group_id uuid,
  is_primary boolean not null default true,
  started_at timestamptz not null,
  local_date date not null,
  sport text not null default 'cycling',
  indoor boolean not null default false,
  title text,
  tags text[] not null default '{}',
  duration_s integer not null check (duration_s > 0),
  moving_s integer check (moving_s is null or moving_s > 0),
  distance_m numeric(10,1) check (distance_m is null or distance_m >= 0),
  elevation_gain_m numeric(8,1) check (elevation_gain_m is null or elevation_gain_m >= 0),
  avg_speed_mps numeric(6,3),
  rpe smallint check (rpe is null or rpe between 1 and 10),
  -- Explicit channel availability flags
  has_power boolean not null default false,
  has_hr boolean not null default false,
  has_cadence boolean not null default false,
  has_gps boolean not null default false,
  has_rpe boolean not null default false,
  -- Power metrics (NULL when has_power = false)
  avg_power_w numeric(6,1),
  np_w numeric(6,1),
  if_ratio numeric(4,3),
  tss numeric(6,1),
  peak_5s_w integer,
  peak_1m_w integer,
  peak_5m_w integer,
  peak_20m_w integer,
  peak_60m_w integer,
  eftp_w integer,
  -- HR & cadence metrics
  avg_hr_bpm smallint,
  max_hr_bpm smallint,
  hr_tss numeric(6,1),
  trimp numeric(6,1),
  avg_cadence_rpm smallint,
  -- Cross-channel & fallback load
  efficiency_factor numeric(5,3),
  aerobic_decoupling_pct numeric(5,2),
  session_rpe_load numeric(6,1),
  primary_load numeric(6,1),
  load_method text not null default 'none' check (load_method in ('tss', 'hrtss', 'trimp', 'srpe', 'none')),
  power_zone_seconds jsonb,
  hr_zone_seconds jsonb,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.activities enable row level security;
alter table public.activities force row level security;

drop policy if exists activities_owner_all on public.activities;
create policy activities_owner_all on public.activities
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create index if not exists activities_user_local_date_idx
  on public.activities (user_id, local_date desc);
create index if not exists activities_user_started_at_idx
  on public.activities (user_id, started_at desc);
create index if not exists activities_user_has_power_date_idx
  on public.activities (user_id, has_power, local_date desc);
create index if not exists activities_tags_gin_idx
  on public.activities using gin (tags);
create unique index if not exists activities_user_source_record_uidx
  on public.activities (user_id, source, source_record_id)
  where source_record_id is not null;

-- ============================================================================
-- 3. activity_power_curve (canonical duration grid 5s..7200s)
-- ============================================================================
create table if not exists public.activity_power_curve (
  activity_id uuid not null references public.activities (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  duration_s integer not null check (duration_s > 0),
  watts integer not null check (watts > 0),
  primary key (activity_id, duration_s)
);

alter table public.activity_power_curve enable row level security;
alter table public.activity_power_curve force row level security;

drop policy if exists activity_power_curve_owner_all on public.activity_power_curve;
create policy activity_power_curve_owner_all on public.activity_power_curve
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create index if not exists activity_power_curve_user_dur_watts_idx
  on public.activity_power_curve (user_id, duration_s, watts desc);

-- ============================================================================
-- 4. activity_laps
-- ============================================================================
create table if not exists public.activity_laps (
  id uuid primary key default gen_random_uuid(),
  activity_id uuid not null references public.activities (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  lap_index smallint not null,
  duration_s integer not null check (duration_s > 0),
  distance_m numeric(10,1),
  avg_power_w numeric(6,1),
  avg_hr_bpm smallint,
  avg_cadence_rpm smallint,
  lap_type text not null default 'lap' check (lap_type in ('warmup', 'work', 'recovery', 'cooldown', 'lap'))
);

alter table public.activity_laps enable row level security;
alter table public.activity_laps force row level security;

drop policy if exists activity_laps_owner_all on public.activity_laps;
create policy activity_laps_owner_all on public.activity_laps
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create index if not exists activity_laps_activity_idx
  on public.activity_laps (activity_id, lap_index);

-- ============================================================================
-- 5. daily_training_load (materialized daily rollup)
-- ============================================================================
create table if not exists public.daily_training_load (
  user_id uuid not null references auth.users (id) on delete cascade,
  local_date date not null,
  total_duration_s integer not null default 0,
  total_distance_m numeric(10,1) not null default 0,
  primary_load numeric(6,1) not null default 0,
  load_method text not null default 'none' check (load_method in ('tss', 'hrtss', 'trimp', 'srpe', 'none')),
  ctl numeric(6,1),
  atl numeric(6,1),
  tsb numeric(6,1),
  primary key (user_id, local_date)
);

alter table public.daily_training_load enable row level security;
alter table public.daily_training_load force row level security;

drop policy if exists daily_training_load_owner_all on public.daily_training_load;
create policy daily_training_load_owner_all on public.daily_training_load
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- ============================================================================
-- 6. measurements (weight, sleep, resting HR, HRV, soreness, notes)
-- ============================================================================
create table if not exists public.measurements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  local_date date not null,
  recorded_at timestamptz not null default now(),
  type_code text not null,
  value numeric(10,3),
  unit text,
  text_value text,
  source text not null default 'manual',
  created_at timestamptz not null default now()
);

alter table public.measurements enable row level security;
alter table public.measurements force row level security;

drop policy if exists measurements_owner_all on public.measurements;
create policy measurements_owner_all on public.measurements
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create index if not exists measurements_user_type_date_idx
  on public.measurements (user_id, type_code, local_date desc);

-- ============================================================================
-- 7. goals (generic multi-goal tracking)
-- ============================================================================
create table if not exists public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  measure text not null,
  measure_params jsonb not null default '{}'::jsonb,
  baseline numeric(10,2),
  target numeric(10,2),
  deadline date,
  priority smallint not null default 2 check (priority between 1 and 5),
  why text,
  status text not null default 'active' check (status in ('active', 'paused', 'completed', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.goals enable row level security;
alter table public.goals force row level security;

drop policy if exists goals_owner_all on public.goals;
create policy goals_owner_all on public.goals
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create index if not exists goals_user_status_priority_idx
  on public.goals (user_id, status, priority asc);

-- ============================================================================
-- 8. events (rides on the plan — club rides, centuries, races)
-- ============================================================================
create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  event_date date not null,
  start_time_local time,
  distance_m numeric(10,1),
  elevation_gain_m numeric(8,1),
  start_location text,
  source_url text,
  priority text not null default 'B' check (priority in ('A', 'B', 'C')),
  day_before_brief_sent_at timestamptz,
  status text not null default 'planned' check (status in ('planned', 'completed', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.events enable row level security;
alter table public.events force row level security;

drop policy if exists events_owner_all on public.events;
create policy events_owner_all on public.events
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create index if not exists events_user_date_idx
  on public.events (user_id, event_date asc);

-- ============================================================================
-- 9. training_plans & plan_days
-- ============================================================================
create table if not exists public.training_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  week_start date not null,
  philosophy text not null default 'polarized',
  involvement text not null default 'week_by_week',
  target_hours numeric(4,1),
  summary text,
  locked_by_human_coach boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, week_start)
);

alter table public.training_plans enable row level security;
alter table public.training_plans force row level security;

drop policy if exists training_plans_owner_all on public.training_plans;
create policy training_plans_owner_all on public.training_plans
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create table if not exists public.plan_days (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.training_plans (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  local_date date not null,
  workout_title text not null,
  workout_type text not null check (workout_type in ('rest', 'easy', 'moderate', 'hard', 'long', 'event', 'strength')),
  target_duration_min integer not null default 0,
  fuel_day_type text not null default 'easy' check (fuel_day_type in ('easy', 'moderate', 'hard', 'long', 'race')),
  linked_event_id uuid references public.events (id) on delete set null,
  notes text,
  unique (plan_id, local_date)
);

alter table public.plan_days enable row level security;
alter table public.plan_days force row level security;

drop policy if exists plan_days_owner_all on public.plan_days;
create policy plan_days_owner_all on public.plan_days
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create index if not exists plan_days_user_date_idx
  on public.plan_days (user_id, local_date asc);

-- ============================================================================
-- 10. external_connections, daily_loop_prefs, daily_loop_sends, mcp_write_idempotency
-- ============================================================================
create table if not exists public.external_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  provider text not null check (provider in ('intervals_icu', 'garmin', 'withings', 'whoop', 'oura')),
  external_athlete_id text,
  encrypted_credentials text,
  scopes text[] not null default '{}',
  status text not null default 'pending' check (status in ('pending', 'connected', 'error', 'revoked')),
  last_synced_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, provider)
);

alter table public.external_connections enable row level security;
alter table public.external_connections force row level security;

drop policy if exists external_connections_owner_all on public.external_connections;
create policy external_connections_owner_all on public.external_connections
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create table if not exists public.daily_loop_prefs (
  user_id uuid primary key references auth.users (id) on delete cascade,
  brief_time_local time not null default '07:00',
  email_fallback_enabled boolean not null default true,
  fallback_delay_min integer not null default 120 check (fallback_delay_min between 15 and 720),
  weekly_email_enabled boolean not null default true,
  weekly_digest_enabled boolean not null default true,
  paused_until date,
  unanswered_nudges smallint not null default 0,
  last_brief_viewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.daily_loop_prefs enable row level security;
alter table public.daily_loop_prefs force row level security;

drop policy if exists daily_loop_prefs_owner_all on public.daily_loop_prefs;
create policy daily_loop_prefs_owner_all on public.daily_loop_prefs
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create table if not exists public.daily_loop_sends (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete cascade,
  direction text not null check (direction in ('outbound', 'inbound')),
  kind text not null,
  idempotency_key text not null unique,
  utc_date date not null default (now() at time zone 'utc')::date,
  utc_month text not null default to_char(now() at time zone 'utc', 'YYYY-MM'),
  provider_message_id text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.daily_loop_sends enable row level security;
alter table public.daily_loop_sends force row level security;

drop policy if exists daily_loop_sends_owner_select on public.daily_loop_sends;
create policy daily_loop_sends_owner_select on public.daily_loop_sends
  for select to authenticated
  using (auth.uid() = user_id);

create index if not exists daily_loop_sends_utc_date_idx
  on public.daily_loop_sends (utc_date, direction);
create index if not exists daily_loop_sends_utc_month_idx
  on public.daily_loop_sends (utc_month, direction);
create index if not exists daily_loop_sends_user_kind_idx
  on public.daily_loop_sends (user_id, kind, created_at desc);

create table if not exists public.mcp_write_idempotency (
  user_id uuid not null references auth.users (id) on delete cascade,
  tool_name text not null,
  client_id text not null,
  response_json jsonb not null,
  created_at timestamptz not null default now(),
  primary key (user_id, tool_name, client_id)
);

alter table public.mcp_write_idempotency enable row level security;
alter table public.mcp_write_idempotency force row level security;

drop policy if exists mcp_write_idempotency_owner_all on public.mcp_write_idempotency;
create policy mcp_write_idempotency_owner_all on public.mcp_write_idempotency
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- ============================================================================
-- 11. 30/15 Coach workout_sessions -> Pedal Crew activities bridge trigger
-- ============================================================================
create or replace function public.bridge_workout_session_to_activity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tz text;
  v_local_date date;
  v_dur_s integer;
  v_avg_power numeric(6,1);
  v_avg_hr smallint;
  v_max_hr smallint;
  v_has_power boolean;
  v_has_hr boolean;
  v_title text;
begin
  select coalesce(rp.timezone, 'America/Los_Angeles')
    into v_tz
    from public.rider_profiles rp
    where rp.user_id = new.user_id;

  if v_tz is null then
    v_tz := 'America/Los_Angeles';
  end if;

  v_local_date := (new.started_at at time zone v_tz)::date;
  v_dur_s := greatest(1, round(new.duration_ms / 1000.0)::integer);

  v_avg_power := nullif((new.summary->>'avgPowerWatts')::numeric, 0);
  v_avg_hr := nullif((new.summary->>'avgHrBpm')::integer, 0)::smallint;
  v_max_hr := nullif((new.summary->>'maxHrBpm')::integer, 0)::smallint;
  v_has_power := v_avg_power is not null;
  v_has_hr := v_avg_hr is not null;
  v_title := format('30/15 Coach (%s%% complete)', new.completion_pct);

  insert into public.activities (
    user_id,
    source,
    source_record_id,
    started_at,
    local_date,
    sport,
    indoor,
    title,
    tags,
    duration_s,
    moving_s,
    has_power,
    has_hr,
    has_cadence,
    has_gps,
    has_rpe,
    avg_power_w,
    avg_hr_bpm,
    max_hr_bpm,
    load_method,
    notes
  )
  values (
    new.user_id,
    'thirty_fifteen',
    new.id,
    new.started_at,
    v_local_date,
    'cycling',
    true,
    v_title,
    array['30_15', 'indoor'],
    v_dur_s,
    v_dur_s,
    v_has_power,
    v_has_hr,
    false,
    false,
    false,
    v_avg_power,
    v_avg_hr,
    v_max_hr,
    'none',
    format('30/15 phone session: target %sW hard / %sW easy (FTP %sW)', new.hard_watts, new.easy_watts, new.ftp_watts)
  )
  on conflict (user_id, source, source_record_id) where source_record_id is not null
  do update set
    duration_s = excluded.duration_s,
    moving_s = excluded.moving_s,
    title = excluded.title,
    has_power = excluded.has_power,
    has_hr = excluded.has_hr,
    avg_power_w = excluded.avg_power_w,
    avg_hr_bpm = excluded.avg_hr_bpm,
    max_hr_bpm = excluded.max_hr_bpm,
    notes = excluded.notes,
    updated_at = now();

  return new;
end;
$$;

drop trigger if exists trg_bridge_workout_session_to_activity on public.workout_sessions;
create trigger trg_bridge_workout_session_to_activity
  after insert or update on public.workout_sessions
  for each row
  execute function public.bridge_workout_session_to_activity();

-- ============================================================================
-- 12. Extend delete_user_cloud_data to clean up Pedal Crew tables too
-- ============================================================================
create or replace function public.delete_user_cloud_data(p_uid uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_uid is null then
    raise exception 'missing user';
  end if;

  -- Pedal Crew tables
  delete from public.mcp_write_idempotency where user_id = p_uid;
  delete from public.daily_loop_sends where user_id = p_uid;
  delete from public.daily_loop_prefs where user_id = p_uid;
  delete from public.external_connections where user_id = p_uid;
  delete from public.plan_days where user_id = p_uid;
  delete from public.training_plans where user_id = p_uid;
  delete from public.events where user_id = p_uid;
  delete from public.goals where user_id = p_uid;
  delete from public.measurements where user_id = p_uid;
  delete from public.daily_training_load where user_id = p_uid;
  delete from public.activity_laps where user_id = p_uid;
  delete from public.activity_power_curve where user_id = p_uid;
  delete from public.activities where user_id = p_uid;
  delete from public.rider_profiles where user_id = p_uid;

  -- Existing 30/15 Coach tables (order preserved)
  delete from public.imported_activities where user_id = p_uid;
  delete from public.workout_sessions where user_id = p_uid;
  delete from public.app_events where user_id = p_uid;
  delete from public.connections where user_id = p_uid;
  delete from public.app_feedback where user_id = p_uid;
  update public.devices set user_id = null where user_id = p_uid;
  delete from public.profiles where id = p_uid;
end;
$$;

revoke all on function public.delete_user_cloud_data(uuid) from public, anon, authenticated;
grant execute on function public.delete_user_cloud_data(uuid) to service_role;

-- ============================================================================
-- 13. Private Storage bucket for signed FIT exports and 24h data export ZIPs
-- ============================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'pedalcrew-exports',
  'pedalcrew-exports',
  false,
  52428800,
  array['application/octet-stream', 'application/zip', 'application/vnd.ant.fit']
)
on conflict (id) do nothing;

drop policy if exists pedalcrew_exports_owner_all on storage.objects;
create policy pedalcrew_exports_owner_all on storage.objects
  for all to authenticated
  using (bucket_id = 'pedalcrew-exports' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'pedalcrew-exports' and (storage.foldername(name))[1] = auth.uid()::text);

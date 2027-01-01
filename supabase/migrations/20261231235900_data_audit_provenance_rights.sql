-- Pedal Crew — Backend Data Hardening: Append-Only Audit Log, Raw Payload Provenance,
-- Extensible Observation Catalog, Complete Export/Delete, and Security Advisor Fixes.
--
-- Additive only. Safe to run on fcunibywhitwynpfxvuu alongside existing 30/15 Coach
-- and Pedal Crew tables. Never drops or renames existing columns or rows.

-- ============================================================================
-- 1. Append-only audit & event log (public.audit_events)
-- ============================================================================
create table if not exists public.audit_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  at timestamptz not null default now(),
  event_type text not null check (event_type ~ '^[a-z][a-z0-9_]{1,63}$'),
  source text not null default 'mcp' check (source ~ '^[a-z0-9_]{2,40}$'),
  actor text not null default 'rider' check (actor in ('rider', 'host_assistant', 'system')),
  client_name text,
  tool_name text,
  entity_type text,
  entity_id text,
  detail jsonb not null default '{}'::jsonb
);

comment on table public.audit_events is
  'Append-only event and audit log for Pedal Crew sign-ins, mutating tool calls, emails, exports, and deletions. Updates are always forbidden; deletes are allowed only during account deletion.';

create index if not exists audit_events_user_at_idx
  on public.audit_events (user_id, at desc);
create index if not exists audit_events_user_type_at_idx
  on public.audit_events (user_id, event_type, at desc);

alter table public.audit_events enable row level security;
alter table public.audit_events force row level security;

revoke all on table public.audit_events from public, anon, authenticated;
grant select, insert on table public.audit_events to authenticated;
grant select, insert, delete on table public.audit_events to service_role;

drop policy if exists audit_events_select_own on public.audit_events;
create policy audit_events_select_own on public.audit_events
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists audit_events_insert_own on public.audit_events;
create policy audit_events_insert_own on public.audit_events
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create or replace function public.audit_events_append_only()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' then
    raise exception 'audit_events is append-only; updates are forbidden';
  end if;
  if tg_op = 'DELETE' then
    if current_setting('app.deleting_account', true) = 'on'
       or current_user = 'supabase_auth_admin' then
      return old;
    end if;
    raise exception 'audit_events is append-only; deletes are only allowed during account deletion';
  end if;
  return null;
end;
$$;

revoke all on function public.audit_events_append_only() from public, anon, authenticated;

drop trigger if exists trg_audit_events_append_only on public.audit_events;
create trigger trg_audit_events_append_only
  before update or delete on public.audit_events
  for each row
  execute function public.audit_events_append_only();

-- ============================================================================
-- 2. Raw source payload retention & open source provenance on public.activities
-- ============================================================================
alter table public.activities
  drop constraint if exists activities_source_check;

alter table public.activities
  add constraint activities_source_check
  check (source ~ '^[a-z0-9_]{2,40}$');

alter table public.activities
  add column if not exists raw_payload jsonb,
  add column if not exists ingested_at timestamptz not null default now(),
  add column if not exists actor text not null default 'rider'
    check (actor in ('rider', 'host_assistant', 'system'));

comment on column public.activities.raw_payload is
  'Original unmodified source payload (Strava, Garmin, Intervals.icu, 30/15 phone session, or manual tool input) kept alongside normalized fields so nothing is lost and re-processing is possible.';

-- Update 30/15 workout_sessions -> activities bridge to retain raw_payload + provenance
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
    actor,
    ingested_at,
    raw_payload,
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
    'system',
    now(),
    to_jsonb(new),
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
    raw_payload = excluded.raw_payload,
    ingested_at = now(),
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

-- Fix Security Advisor warning: trigger functions should not be RPC-callable by anon/authenticated
revoke all on function public.bridge_workout_session_to_activity() from public, anon, authenticated;

-- ============================================================================
-- 3. Extensible observation model: measurement_types catalog + measurements provenance
-- ============================================================================
create table if not exists public.measurement_types (
  code text primary key check (code ~ '^[a-z][a-z0-9_]{1,63}$'),
  category text not null check (category in ('body', 'recovery', 'sleep', 'nutrition', 'performance', 'subjective', 'other')),
  label text not null,
  canonical_unit text,
  min_value numeric(10,3),
  max_value numeric(10,3),
  description text,
  created_at timestamptz not null default now()
);

alter table public.measurement_types enable row level security;
alter table public.measurement_types force row level security;

revoke all on table public.measurement_types from public, anon, authenticated;
grant select on table public.measurement_types to anon, authenticated;

drop policy if exists measurement_types_read on public.measurement_types;
create policy measurement_types_read on public.measurement_types
  for select to anon, authenticated
  using (true);

insert into public.measurement_types (code, category, label, canonical_unit, min_value, max_value, description)
values
  ('weight_kg', 'body', 'Body weight', 'kg', 30, 250, 'Body mass in kilograms'),
  ('body_fat_pct', 'body', 'Body fat percentage', '%', 2, 70, 'Body fat percentage (Withings, DEXA, etc.)'),
  ('resting_hr_bpm', 'recovery', 'Resting heart rate', 'bpm', 25, 130, 'Morning or overnight resting heart rate'),
  ('hrv_rmssd_ms', 'recovery', 'HRV (rMSSD)', 'ms', 5, 300, 'Heart rate variability rMSSD in milliseconds (Whoop, Oura, Garmin)'),
  ('readiness_score', 'recovery', 'Readiness score', 'score', 0, 100, 'Provider readiness or recovery score (0-100)'),
  ('sleep_hours', 'sleep', 'Sleep duration', 'h', 0, 24, 'Total sleep duration in hours'),
  ('sleep_score', 'sleep', 'Sleep score', 'score', 0, 100, 'Provider sleep quality score (0-100)'),
  ('soreness', 'subjective', 'Leg soreness', '1-10', 1, 10, 'Subjective soreness rating (1=fresh, 10=very sore)'),
  ('energy', 'subjective', 'Energy level', '1-10', 1, 10, 'Subjective energy rating (1=depleted, 10=great)'),
  ('stress', 'subjective', 'Stress level', '1-10', 1, 10, 'Subjective stress rating (1=calm, 10=high)'),
  ('vo2max', 'performance', 'VO2 max estimate', 'ml/kg/min', 15, 100, 'Estimated VO2 max'),
  ('ftp_w', 'performance', 'Functional Threshold Power', 'W', 50, 650, 'FTP test or estimate in watts'),
  ('calories_kcal', 'nutrition', 'Daily calories', 'kcal', 0, 15000, 'Total energy intake'),
  ('carbs_g', 'nutrition', 'Carbohydrates', 'g', 0, 2500, 'Carbohydrate intake in grams'),
  ('protein_g', 'nutrition', 'Protein', 'g', 0, 1000, 'Protein intake in grams'),
  ('fat_g', 'nutrition', 'Fat', 'g', 0, 1000, 'Fat intake in grams'),
  ('hydration_ml', 'nutrition', 'Hydration', 'ml', 0, 20000, 'Fluid intake in milliliters'),
  ('note', 'subjective', 'Rider note', null, null, null, 'Free-text observation or check-in note')
on conflict (code) do nothing;

alter table public.measurements
  add column if not exists source_record_id text,
  add column if not exists ingested_at timestamptz not null default now(),
  add column if not exists raw_payload jsonb,
  add column if not exists metadata jsonb not null default '{}'::jsonb,
  add column if not exists actor text not null default 'rider'
    check (actor in ('rider', 'host_assistant', 'system')),
  add column if not exists updated_at timestamptz not null default now();

alter table public.measurements
  drop constraint if exists measurements_source_check;
alter table public.measurements
  add constraint measurements_source_check
  check (source ~ '^[a-z0-9_]{2,40}$');

alter table public.measurements
  drop constraint if exists measurements_type_code_check;
alter table public.measurements
  add constraint measurements_type_code_check
  check (type_code ~ '^[a-z][a-z0-9_]{1,63}$');

create unique index if not exists measurements_user_source_record_uidx
  on public.measurements (user_id, source, source_record_id)
  where source_record_id is not null;

-- ============================================================================
-- 4. Widen external_connections.provider to open lowercase snake_case vocabulary
-- ============================================================================
alter table public.external_connections
  drop constraint if exists external_connections_provider_check;
alter table public.external_connections
  add constraint external_connections_provider_check
  check (provider ~ '^[a-z0-9_]{2,40}$');

-- ============================================================================
-- 5. Update delete_user_cloud_data and delete_my_account to cover audit_events
--    and set app.deleting_account = 'on' inside the transaction.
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

  -- Allow the append-only trigger on audit_events to delete this user's rows
  perform set_config('app.deleting_account', 'on', true);

  -- Pedal Crew tables
  delete from public.audit_events where user_id = p_uid;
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

create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not signed in';
  end if;

  perform set_config('app.deleting_account', 'on', true);

  -- Pedal Crew tables
  delete from public.audit_events where user_id = v_uid;
  delete from public.mcp_write_idempotency where user_id = v_uid;
  delete from public.daily_loop_sends where user_id = v_uid;
  delete from public.daily_loop_prefs where user_id = v_uid;
  delete from public.external_connections where user_id = v_uid;
  delete from public.plan_days where user_id = v_uid;
  delete from public.training_plans where user_id = v_uid;
  delete from public.events where user_id = v_uid;
  delete from public.goals where user_id = v_uid;
  delete from public.measurements where user_id = v_uid;
  delete from public.daily_training_load where user_id = v_uid;
  delete from public.activity_laps where user_id = v_uid;
  delete from public.activity_power_curve where user_id = v_uid;
  delete from public.activities where user_id = v_uid;
  delete from public.rider_profiles where user_id = v_uid;

  -- Existing 30/15 Coach tables
  delete from public.imported_activities where user_id = v_uid;
  delete from public.workout_sessions where user_id = v_uid;
  delete from public.app_events where user_id = v_uid;
  delete from public.connections where user_id = v_uid;
  delete from public.app_feedback where user_id = v_uid;
  update public.devices set user_id = null where user_id = v_uid;
  delete from public.profiles where id = v_uid;
  delete from auth.users where id = v_uid;
end;
$$;

revoke all on function public.delete_my_account() from public, anon, authenticated;
grant execute on function public.delete_my_account() to authenticated, service_role;

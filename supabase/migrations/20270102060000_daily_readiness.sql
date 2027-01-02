-- Pedal Crew — Daily Readiness ("Body Check") from Wearables & Reversible Plan-Day Adjustments
--
-- 1. Seeds missing wearable observation_types (body_battery, stress_avg, training_readiness,
--    hrv_status, subjective_readiness) and default source_priorities.
-- 2. Creates public.daily_readiness (forced RLS, versioned derived output per rider/day).
-- 3. Adds readiness_adjustment jsonb to public.plan_days so yellow/red adjustments are reversible.
-- 4. Updates delete_user_cloud_data(uuid) to cover daily_readiness.

-- ============================================================================
-- 1. Seed additional wearable & subjective observation_types + source_priorities
-- ============================================================================
insert into public.observation_types (
  code, category, label, value_kind, span_kind, aggregation,
  canonical_unit, allowed_units, component_schema, min_value, max_value, description
)
values
  ('body_battery', 'recovery', 'Body Battery at wake', 'numeric', 'instant', 'last', 'score',
    '{"score":{"scale":1},"%":{"scale":1}}'::jsonb,
    null, 0, 100, 'Garmin Body Battery level at wake (0-100)'),
  ('stress_avg', 'recovery', 'Average stress score', 'numeric', 'interval', 'avg', 'score',
    '{"score":{"scale":1}}'::jsonb,
    null, 0, 100, 'Garmin average daily or overnight autonomic stress (0-100)'),
  ('training_readiness', 'recovery', 'Training readiness', 'numeric', 'instant', 'last', 'score',
    '{"score":{"scale":1}}'::jsonb,
    null, 0, 100, 'Garmin Training Readiness score (0-100)'),
  ('hrv_status', 'recovery', 'HRV status', 'text', 'instant', 'last', null,
    '{}'::jsonb,
    null, null, null, 'Wearable HRV status label (Balanced, Unbalanced, Low, Poor)'),
  ('subjective_readiness', 'subjective', 'Subjective readiness', 'text', 'instant', 'last', null,
    '{}'::jsonb,
    null, null, null, 'Rider-reported morning feeling (fresh, normal, tired, sore, sick)')
on conflict (code) do nothing;

insert into public.source_priorities (type_code, source_order, overlap_window_minutes)
values
  ('body_battery', array['garmin', 'manual'], 720),
  ('stress_avg', array['garmin', 'oura', 'whoop', 'manual'], 1440),
  ('training_readiness', array['garmin', 'oura', 'whoop', 'manual'], 720),
  ('hrv_status', array['garmin', 'whoop', 'oura', 'manual'], 720),
  ('subjective_readiness', array['manual'], 720)
on conflict (type_code) do nothing;

-- ============================================================================
-- 2. public.daily_readiness (derived daily body check per rider/day)
-- ============================================================================
create table if not exists public.daily_readiness (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  local_date date not null,
  status text not null check (status in ('green', 'yellow', 'red')),
  score double precision check (score is null or (score >= 0 and score <= 100)),
  confidence text not null check (confidence in ('high', 'medium', 'low')),
  baseline_days integer not null default 0 check (baseline_days >= 0),
  headline text not null,
  reasons text[] not null default '{}',
  signals jsonb not null default '{}'::jsonb,
  recommended_action text not null check (
    recommended_action in ('as_planned', 'optional_addon', 'downgrade_z2', 'shorten', 'recovery_or_rest')
  ),
  adjustment_applied boolean not null default false,
  rider_kept_original boolean not null default false,
  derived_version text not null default 'readiness-v1',
  derived_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, local_date)
);

create index if not exists daily_readiness_user_date_idx
  on public.daily_readiness (user_id, local_date desc);

alter table public.daily_readiness enable row level security;
alter table public.daily_readiness force row level security;

drop policy if exists daily_readiness_owner_all on public.daily_readiness;
create policy daily_readiness_owner_all on public.daily_readiness
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.daily_readiness to authenticated;
grant all on public.daily_readiness to service_role;

-- ============================================================================
-- 3. Reversible readiness adjustment snapshot on public.plan_days
-- ============================================================================
alter table public.plan_days
  add column if not exists readiness_adjustment jsonb;

-- ============================================================================
-- 4. Update delete_user_cloud_data(uuid) to cover daily_readiness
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
  delete from public.profile_question_log where user_id = p_uid;
  delete from public.ride_account_statuses where user_id = p_uid;
  delete from public.external_connections where user_id = p_uid;
  delete from public.ride_option_picks where user_id = p_uid;
  delete from public.rider_club_memberships where user_id = p_uid;
  delete from public.local_ride_results where user_id = p_uid;
  delete from public.daily_readiness where user_id = p_uid;
  delete from public.plan_days where user_id = p_uid;
  delete from public.training_plans where user_id = p_uid;
  delete from public.events where user_id = p_uid;
  delete from public.goals where user_id = p_uid;
  delete from public.user_source_priorities where user_id = p_uid;
  delete from public.observations where user_id = p_uid;
  delete from public.daily_training_load where user_id = p_uid;
  delete from public.activity_streams where user_id = p_uid;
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

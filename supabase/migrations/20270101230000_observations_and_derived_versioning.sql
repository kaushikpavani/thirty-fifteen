-- Pedal Crew — General Observation Data Model, Source Priorities & Derived Metrics Versioning
--
-- Future-proofs non-ride health/body/sleep/recovery/lab/metabolic data so new sources
-- (Whoop, Oura, Apple Health, DEXA, CGM, blood panels, smart scales) need only a code
-- adapter + catalog rows, with zero future schema migrations.

-- ============================================================================
-- 1. public.observation_types (extensible catalog, Open mHealth / FHIR inspired)
-- ============================================================================
create table if not exists public.observation_types (
  code text primary key check (code ~ '^[a-z][a-z0-9_]{1,63}$'),
  category text not null check (
    category in ('body', 'recovery', 'sleep', 'nutrition', 'performance', 'metabolic', 'labs', 'activity', 'subjective', 'other')
  ),
  label text not null,
  value_kind text not null default 'numeric' check (value_kind in ('numeric', 'json', 'text', 'boolean')),
  span_kind text not null default 'instant' check (span_kind in ('instant', 'interval')),
  aggregation text not null default 'last' check (aggregation in ('sum', 'avg', 'last', 'min', 'max', 'duration', 'none')),
  canonical_unit text,
  allowed_units jsonb not null default '{}'::jsonb,
  component_schema jsonb,
  min_value double precision,
  max_value double precision,
  description text,
  created_at timestamptz not null default now()
);

alter table public.observation_types enable row level security;
alter table public.observation_types force row level security;

revoke all on table public.observation_types from public, anon, authenticated;
grant select on table public.observation_types to anon, authenticated;

drop policy if exists observation_types_read on public.observation_types;
create policy observation_types_read on public.observation_types
  for select to anon, authenticated
  using (true);

-- Seed canonical future types + preserve all legacy measurement_types codes
insert into public.observation_types (
  code, category, label, value_kind, span_kind, aggregation,
  canonical_unit, allowed_units, component_schema, min_value, max_value, description
)
values
  -- Body composition
  ('weight', 'body', 'Body weight', 'numeric', 'instant', 'last', 'kg',
    '{"kg":{"scale":1},"lb":{"scale":0.45359237},"lbs":{"scale":0.45359237},"g":{"scale":0.001}}'::jsonb,
    null, 20, 350, 'Body mass in kilograms'),
  ('weight_kg', 'body', 'Body weight', 'numeric', 'instant', 'last', 'kg',
    '{"kg":{"scale":1},"lb":{"scale":0.45359237},"lbs":{"scale":0.45359237},"g":{"scale":0.001}}'::jsonb,
    null, 20, 350, 'Body mass in kilograms (legacy alias for weight)'),
  ('body_fat_pct', 'body', 'Body fat percentage', 'numeric', 'instant', 'last', '%',
    '{"%":{"scale":1},"pct":{"scale":1}}'::jsonb,
    null, 2, 70, 'Total body fat percentage (DEXA, Withings, Garmin)'),
  ('lean_mass', 'body', 'Lean body mass', 'numeric', 'instant', 'last', 'kg',
    '{"kg":{"scale":1},"lb":{"scale":0.45359237},"lbs":{"scale":0.45359237}}'::jsonb,
    null, 15, 200, 'Total lean mass in kilograms'),
  ('dexa_scan', 'body', 'DEXA body composition scan', 'json', 'instant', 'last', null,
    '{}'::jsonb,
    '{"type":"object","properties":{"total_mass_kg":{"type":"number"},"total_body_fat_pct":{"type":"number"},"total_lean_mass_kg":{"type":"number"},"total_fat_mass_kg":{"type":"number"},"bone_mineral_density_g_cm2":{"type":"number"},"visceral_fat_g":{"type":"number"},"regions":{"type":"object","properties":{"arms":{"type":"object"},"legs":{"type":"object"},"trunk":{"type":"object"}}}}}'::jsonb,
    null, null, 'Full DEXA scan with regional body composition (arms, legs, trunk, BMD, visceral fat)'),

  -- Recovery & autonomic
  ('hrv_rmssd', 'recovery', 'HRV (rMSSD)', 'numeric', 'instant', 'avg', 'ms',
    '{"ms":{"scale":1}}'::jsonb,
    null, 5, 350, 'Heart rate variability rMSSD in milliseconds (Whoop, Oura, Garmin)'),
  ('hrv_rmssd_ms', 'recovery', 'HRV (rMSSD)', 'numeric', 'instant', 'avg', 'ms',
    '{"ms":{"scale":1}}'::jsonb,
    null, 5, 350, 'Heart rate variability rMSSD in milliseconds (legacy alias)'),
  ('hrv_ms', 'recovery', 'HRV', 'numeric', 'instant', 'avg', 'ms',
    '{"ms":{"scale":1}}'::jsonb,
    null, 5, 350, 'Heart rate variability in milliseconds (Intervals.icu alias)'),
  ('resting_hr', 'recovery', 'Resting heart rate', 'numeric', 'instant', 'last', 'bpm',
    '{"bpm":{"scale":1}}'::jsonb,
    null, 25, 140, 'Morning or overnight resting heart rate'),
  ('resting_hr_bpm', 'recovery', 'Resting heart rate', 'numeric', 'instant', 'last', 'bpm',
    '{"bpm":{"scale":1}}'::jsonb,
    null, 25, 140, 'Morning or overnight resting heart rate (legacy alias)'),
  ('recovery_score', 'recovery', 'Recovery score', 'numeric', 'instant', 'last', 'score',
    '{"score":{"scale":1},"%":{"scale":1}}'::jsonb,
    null, 0, 100, 'Wearable recovery score (0-100, e.g. Whoop)'),
  ('readiness_score', 'recovery', 'Readiness score', 'numeric', 'instant', 'last', 'score',
    '{"score":{"scale":1},"%":{"scale":1}}'::jsonb,
    null, 0, 100, 'Provider readiness score (0-100, e.g. Oura, Garmin)'),
  ('strain', 'recovery', 'Daily cardiovascular strain', 'numeric', 'interval', 'max', 'strain',
    '{"strain":{"scale":1}}'::jsonb,
    null, 0, 21, 'Daily cardiovascular strain (0-21 Whoop scale)'),
  ('respiratory_rate', 'recovery', 'Respiratory rate', 'numeric', 'instant', 'avg', 'rpm',
    '{"rpm":{"scale":1},"brpm":{"scale":1}}'::jsonb,
    null, 5, 45, 'Overnight respiratory rate in breaths per minute'),
  ('skin_temp_delta_c', 'recovery', 'Skin temperature deviation', 'numeric', 'instant', 'avg', 'C',
    '{"C":{"scale":1},"F":{"scale":0.5555555556}}'::jsonb,
    null, -5, 5, 'Overnight skin temperature delta from baseline in Celsius'),
  ('spo2_pct', 'recovery', 'Blood oxygen saturation (SpO2)', 'numeric', 'instant', 'avg', '%',
    '{"%":{"scale":1}}'::jsonb,
    null, 70, 100, 'Peripheral capillary oxygen saturation percentage'),

  -- Sleep
  ('sleep_session', 'sleep', 'Sleep session', 'json', 'interval', 'duration', 'min',
    '{"min":{"scale":1},"h":{"scale":60},"s":{"scale":0.0166666667}}'::jsonb,
    '{"type":"object","properties":{"total_min":{"type":"number"},"deep_min":{"type":"number"},"rem_min":{"type":"number"},"light_min":{"type":"number"},"awake_min":{"type":"number"},"efficiency_pct":{"type":"number"},"score":{"type":"number"},"respiratory_rate":{"type":"number"},"nap":{"type":"boolean"}}}'::jsonb,
    null, null, 'Sleep interval with start_at, end_at, and stage breakdown'),
  ('sleep_hours', 'sleep', 'Sleep duration', 'numeric', 'interval', 'sum', 'h',
    '{"h":{"scale":1},"hr":{"scale":1},"min":{"scale":0.0166666667},"s":{"scale":0.0002777778}}'::jsonb,
    null, 0, 24, 'Total sleep duration in hours'),
  ('sleep_score', 'sleep', 'Sleep score', 'numeric', 'instant', 'last', 'score',
    '{"score":{"scale":1},"%":{"scale":1}}'::jsonb,
    null, 0, 100, 'Provider sleep quality score (0-100)'),

  -- Metabolic & Labs
  ('glucose', 'metabolic', 'Blood / interstitial glucose', 'numeric', 'instant', 'avg', 'mg/dL',
    '{"mg/dL":{"scale":1},"mg/dl":{"scale":1},"mmol/L":{"scale":18.0182},"mmol/l":{"scale":18.0182}}'::jsonb,
    null, 20, 600, 'Blood or CGM interstitial glucose in mg/dL'),
  ('blood_panel', 'labs', 'Blood lab panel', 'json', 'instant', 'none', null,
    '{}'::jsonb,
    '{"type":"object","properties":{"panel_name":{"type":"string"},"lab_name":{"type":"string"},"fasting":{"type":"boolean"},"markers":{"type":"array","items":{"type":"object","properties":{"code":{"type":"string"},"name":{"type":"string"},"value":{"type":"number"},"unit":{"type":"string"},"ref_low":{"type":"number"},"ref_high":{"type":"number"},"flag":{"type":"string"}}}}}}'::jsonb,
    null, null, 'Structured blood lab panel (CBC, CMP, lipids, ferritin, vitamin D, HbA1c, etc.)'),

  -- Activity & Performance
  ('steps', 'activity', 'Daily step count', 'numeric', 'interval', 'sum', 'steps',
    '{"steps":{"scale":1},"count":{"scale":1}}'::jsonb,
    null, 0, 200000, 'Daily or interval step count'),
  ('vo2max', 'performance', 'VO2 max estimate', 'numeric', 'instant', 'last', 'ml/kg/min',
    '{"ml/kg/min":{"scale":1}}'::jsonb,
    null, 15, 100, 'Estimated VO2 max'),
  ('ftp_w', 'performance', 'Functional Threshold Power', 'numeric', 'instant', 'last', 'W',
    '{"W":{"scale":1},"w":{"scale":1},"watts":{"scale":1}}'::jsonb,
    null, 50, 700, 'FTP test or estimate in watts'),

  -- Nutrition
  ('calories_kcal', 'nutrition', 'Daily calories', 'numeric', 'interval', 'sum', 'kcal',
    '{"kcal":{"scale":1},"cal":{"scale":1},"kJ":{"scale":0.239006}}'::jsonb,
    null, 0, 20000, 'Total energy intake in kilocalories'),
  ('carbs_g', 'nutrition', 'Carbohydrates', 'numeric', 'interval', 'sum', 'g',
    '{"g":{"scale":1},"oz":{"scale":28.3495}}'::jsonb,
    null, 0, 2500, 'Carbohydrate intake in grams'),
  ('protein_g', 'nutrition', 'Protein', 'numeric', 'interval', 'sum', 'g',
    '{"g":{"scale":1},"oz":{"scale":28.3495}}'::jsonb,
    null, 0, 1000, 'Protein intake in grams'),
  ('fat_g', 'nutrition', 'Fat', 'numeric', 'interval', 'sum', 'g',
    '{"g":{"scale":1},"oz":{"scale":28.3495}}'::jsonb,
    null, 0, 1000, 'Fat intake in grams'),
  ('hydration_ml', 'nutrition', 'Hydration', 'numeric', 'interval', 'sum', 'ml',
    '{"ml":{"scale":1},"L":{"scale":1000},"l":{"scale":1000},"oz":{"scale":29.5735},"fl_oz":{"scale":29.5735}}'::jsonb,
    null, 0, 25000, 'Fluid intake in milliliters'),

  -- Subjective
  ('soreness', 'subjective', 'Leg soreness', 'numeric', 'instant', 'last', '1-10',
    '{"1-10":{"scale":1}}'::jsonb,
    null, 1, 10, 'Subjective soreness rating (1=fresh, 10=very sore)'),
  ('energy', 'subjective', 'Energy level', 'numeric', 'instant', 'last', '1-10',
    '{"1-10":{"scale":1}}'::jsonb,
    null, 1, 10, 'Subjective energy rating (1=depleted, 10=great)'),
  ('stress', 'subjective', 'Stress level', 'numeric', 'instant', 'last', '1-10',
    '{"1-10":{"scale":1}}'::jsonb,
    null, 1, 10, 'Subjective stress rating (1=calm, 10=high)'),
  ('note', 'subjective', 'Rider note', 'text', 'instant', 'none', null,
    '{}'::jsonb,
    null, null, null, 'Free-text observation or check-in note')
on conflict (code) do nothing;

-- ============================================================================
-- 2. public.source_priorities (global defaults) & public.user_source_priorities
-- ============================================================================
create table if not exists public.source_priorities (
  type_code text primary key references public.observation_types (code) on delete cascade,
  source_order text[] not null,
  overlap_window_minutes integer not null default 720 check (overlap_window_minutes >= 0),
  updated_at timestamptz not null default now()
);

alter table public.source_priorities enable row level security;
alter table public.source_priorities force row level security;

revoke all on table public.source_priorities from public, anon, authenticated;
grant select on table public.source_priorities to anon, authenticated;

drop policy if exists source_priorities_read on public.source_priorities;
create policy source_priorities_read on public.source_priorities
  for select to anon, authenticated
  using (true);

insert into public.source_priorities (type_code, source_order, overlap_window_minutes)
values
  ('hrv_rmssd', array['whoop', 'oura', 'garmin', 'apple_health', 'intervals_icu', 'manual'], 720),
  ('hrv_rmssd_ms', array['whoop', 'oura', 'garmin', 'apple_health', 'intervals_icu', 'manual'], 720),
  ('hrv_ms', array['whoop', 'oura', 'garmin', 'apple_health', 'intervals_icu', 'manual'], 720),
  ('resting_hr', array['whoop', 'oura', 'garmin', 'apple_health', 'intervals_icu', 'manual'], 720),
  ('resting_hr_bpm', array['whoop', 'oura', 'garmin', 'apple_health', 'intervals_icu', 'manual'], 720),
  ('sleep_session', array['whoop', 'oura', 'garmin', 'apple_health', 'intervals_icu', 'manual'], 720),
  ('sleep_hours', array['whoop', 'oura', 'garmin', 'apple_health', 'intervals_icu', 'manual'], 720),
  ('sleep_score', array['whoop', 'oura', 'garmin', 'apple_health', 'intervals_icu', 'manual'], 720),
  ('recovery_score', array['whoop', 'oura', 'garmin', 'intervals_icu', 'manual'], 720),
  ('readiness_score', array['oura', 'whoop', 'garmin', 'intervals_icu', 'manual'], 720),
  ('strain', array['whoop', 'garmin', 'apple_health', 'manual'], 1440),
  ('dexa_scan', array['dexa', 'dexa_upload', 'manual'], 1440),
  ('body_fat_pct', array['dexa', 'dexa_upload', 'withings', 'garmin', 'apple_health', 'manual'], 1440),
  ('lean_mass', array['dexa', 'dexa_upload', 'withings', 'garmin', 'apple_health', 'manual'], 1440),
  ('weight', array['withings', 'dexa', 'dexa_upload', 'garmin', 'apple_health', 'manual'], 720),
  ('weight_kg', array['withings', 'dexa', 'dexa_upload', 'garmin', 'apple_health', 'manual'], 720),
  ('glucose', array['cgm', 'dexcom', 'libre', 'blood_lab', 'apple_health', 'manual'], 60),
  ('blood_panel', array['blood_lab', 'manual'], 1440),
  ('steps', array['garmin', 'apple_health', 'oura', 'whoop', 'manual'], 1440),
  ('vo2max', array['garmin', 'apple_health', 'intervals_icu', 'manual'], 1440)
on conflict (type_code) do nothing;

create table if not exists public.user_source_priorities (
  user_id uuid not null references auth.users (id) on delete cascade,
  type_code text not null references public.observation_types (code) on delete cascade,
  source_order text[] not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, type_code)
);

alter table public.user_source_priorities enable row level security;
alter table public.user_source_priorities force row level security;

drop policy if exists user_source_priorities_owner_all on public.user_source_priorities;
create policy user_source_priorities_owner_all on public.user_source_priorities
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- ============================================================================
-- 3. public.observations (unified time-series & structured observation store)
-- ============================================================================
create table if not exists public.observations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  type_code text not null references public.observation_types (code),
  start_at timestamptz not null,
  end_at timestamptz,
  local_date date not null,
  value_num double precision,
  value_json jsonb,
  value_text text,
  value_bool boolean,
  unit text,
  original_value double precision,
  original_unit text,
  source text not null default 'manual' check (source ~ '^[a-z0-9_]{2,40}$'),
  source_record_id text,
  device text,
  confidence double precision not null default 0.8 check (confidence >= 0 and confidence <= 1),
  is_primary boolean not null default true,
  dedupe_key text not null,
  legacy_measurement_id uuid,
  raw_payload jsonb,
  raw_file_path text,
  metadata jsonb not null default '{}'::jsonb,
  actor text not null default 'rider' check (actor in ('rider', 'host_assistant', 'system')),
  ingested_at timestamptz not null default now(),
  schema_version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint observations_end_after_start check (end_at is null or end_at >= start_at)
);

alter table public.observations enable row level security;
alter table public.observations force row level security;

drop policy if exists observations_owner_all on public.observations;
create policy observations_owner_all on public.observations
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create unique index if not exists observations_user_dedupe_uidx
  on public.observations (user_id, dedupe_key);

create index if not exists observations_user_type_start_idx
  on public.observations (user_id, type_code, start_at desc);

create index if not exists observations_user_type_date_idx
  on public.observations (user_id, type_code, local_date desc);

create index if not exists observations_user_primary_date_idx
  on public.observations (user_id, type_code, local_date desc)
  where is_primary = true;

-- ============================================================================
-- 4. Lossless migration of public.measurements -> public.observations
--    and replacement of legacy tables with security_invoker compatibility views
-- ============================================================================
do $$
begin
  if exists (
    select 1 from pg_tables
    where schemaname = 'public' and tablename = 'measurements'
  ) then
    -- Ensure every existing type_code in measurements exists in observation_types
    insert into public.observation_types (code, category, label, value_kind, span_kind, aggregation, description)
    select distinct
      m.type_code,
      'other',
      initcap(replace(m.type_code, '_', ' ')),
      case when m.value is null and m.text_value is not null then 'text' else 'numeric' end,
      'instant',
      'last',
      'Migrated legacy measurement type'
    from public.measurements m
    where m.type_code ~ '^[a-z][a-z0-9_]{1,63}$'
    on conflict (code) do nothing;

    -- Losslessly copy all rows from public.measurements into public.observations
    insert into public.observations (
      user_id,
      type_code,
      start_at,
      end_at,
      local_date,
      value_num,
      value_json,
      value_text,
      value_bool,
      unit,
      original_value,
      original_unit,
      source,
      source_record_id,
      device,
      confidence,
      is_primary,
      dedupe_key,
      legacy_measurement_id,
      raw_payload,
      raw_file_path,
      metadata,
      actor,
      ingested_at,
      schema_version,
      created_at,
      updated_at
    )
    select
      m.user_id,
      m.type_code,
      m.recorded_at,
      null,
      m.local_date,
      m.value::double precision,
      null,
      m.text_value,
      null,
      m.unit,
      m.value::double precision,
      m.unit,
      m.source,
      m.source_record_id,
      null,
      case when m.source = 'manual' then 0.5 else 0.9 end,
      true,
      'legacy:measurement:' || m.id::text,
      m.id,
      m.raw_payload,
      null,
      coalesce(m.metadata, '{}'::jsonb),
      coalesce(m.actor, 'rider'),
      coalesce(m.ingested_at, m.created_at, now()),
      1,
      coalesce(m.created_at, now()),
      coalesce(m.updated_at, m.created_at, now())
    from public.measurements m
    on conflict (user_id, dedupe_key) do nothing;

    drop table public.measurements;
  end if;

  if exists (
    select 1 from pg_tables
    where schemaname = 'public' and tablename = 'measurement_types'
  ) then
    drop table public.measurement_types;
  end if;
end;
$$;

-- Compatibility views (security_invoker = true so caller RLS applies)
create or replace view public.measurements
with (security_invoker = true) as
select
  o.id,
  o.user_id,
  o.local_date,
  o.start_at as recorded_at,
  o.type_code,
  o.value_num as value,
  o.unit,
  o.value_text as text_value,
  o.source,
  o.source_record_id,
  o.raw_payload,
  o.metadata,
  o.actor,
  o.ingested_at,
  o.created_at,
  o.updated_at
from public.observations o
where o.is_primary = true;

grant select on public.measurements to authenticated;

create or replace view public.measurement_types
with (security_invoker = true) as
select
  t.code,
  t.category,
  t.label,
  t.canonical_unit,
  t.min_value,
  t.max_value,
  t.description,
  t.created_at
from public.observation_types t;

grant select on public.measurement_types to anon, authenticated;

-- ============================================================================
-- 5. Derived metrics versioning on activities, daily_training_load, rider_profiles
-- ============================================================================
alter table public.activities
  add column if not exists derived_version text not null default 'v1',
  add column if not exists derived_at timestamptz;

alter table public.daily_training_load
  add column if not exists derived_version text not null default 'v1',
  add column if not exists derived_at timestamptz;

alter table public.rider_profiles
  add column if not exists ftp_derived_version text,
  add column if not exists ftp_derived_at timestamptz;

-- ============================================================================
-- 6. Update delete_user_cloud_data to cover observations & user_source_priorities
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
  delete from public.ride_account_statuses where user_id = p_uid;
  delete from public.external_connections where user_id = p_uid;
  delete from public.ride_option_picks where user_id = p_uid;
  delete from public.rider_club_memberships where user_id = p_uid;
  delete from public.local_ride_results where user_id = p_uid;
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

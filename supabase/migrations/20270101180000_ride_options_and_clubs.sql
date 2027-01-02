-- Pedal Crew — Ride Options (Routes & Clubs) schema on fcunibywhitwynpfxvuu.
-- Adds:
-- 1. rider_profiles.ride_type, ride_type_source, ride_type_inferred_from, ride_mix_prefs
-- 2. public.local_clubs (shared per-area club directory, read-only for authenticated, server-managed)
-- 3. public.rider_club_memberships (private per-rider club membership, owner RLS)
-- 4. public.ride_option_picks (private per-rider pick history for preference learning, owner RLS)
-- 5. Updated public.delete_user_cloud_data(uuid) covering the new user-owned tables.

-- ============================================================================
-- 1. rider_profiles ride-type & mix-preference columns
-- ============================================================================
alter table public.rider_profiles
  add column if not exists ride_type text
    check (ride_type is null or ride_type in ('road', 'gravel', 'mtb', 'mixed')),
  add column if not exists ride_type_source text
    check (ride_type_source is null or ride_type_source in ('rider', 'inferred_history', 'inferred_clubs')),
  add column if not exists ride_type_inferred_from jsonb not null default '{}'::jsonb,
  add column if not exists ride_mix_prefs jsonb not null default '{}'::jsonb;

-- ============================================================================
-- 2. public.local_clubs (shared per-area club/organizer directory — catalog)
-- ============================================================================
create table if not exists public.local_clubs (
  id uuid primary key default gen_random_uuid(),
  area_key text not null,
  city text not null,
  lat numeric(9,6),
  lon numeric(9,6),
  name text not null,
  url text not null,
  calendar_url text,
  ride_types text[] not null default '{road}'
    check (ride_types <@ array['road', 'gravel', 'mtb']::text[] and cardinality(ride_types) >= 1),
  organizer_kind text not null default 'club'
    check (organizer_kind in ('club', 'organizer', 'shop', 'community')),
  source text not null default 'host_search',
  added_by_kind text not null default 'host_assistant'
    check (added_by_kind in ('rider', 'host_assistant', 'system')),
  last_verified_at timestamptz not null default now(),
  notes text,
  dedupe_key text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists local_clubs_area_idx
  on public.local_clubs (area_key, last_verified_at desc);

alter table public.local_clubs enable row level security;
alter table public.local_clubs force row level security;

drop policy if exists local_clubs_read_authenticated on public.local_clubs;
create policy local_clubs_read_authenticated on public.local_clubs
  for select to authenticated
  using (true);

-- ============================================================================
-- 3. public.rider_club_memberships (private per-rider membership)
-- ============================================================================
create table if not exists public.rider_club_memberships (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  club_id uuid references public.local_clubs (id) on delete set null,
  club_name text not null,
  club_url text,
  calendar_url text,
  ride_types text[] not null default '{}',
  source text not null default 'rider',
  status text not null default 'active' check (status in ('active', 'muted')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists rider_club_memberships_user_name_idx
  on public.rider_club_memberships (user_id, lower(club_name));

alter table public.rider_club_memberships enable row level security;
alter table public.rider_club_memberships force row level security;

drop policy if exists rider_club_memberships_owner_all on public.rider_club_memberships;
create policy rider_club_memberships_owner_all on public.rider_club_memberships
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- ============================================================================
-- 4. public.ride_option_picks (private per-rider pick history)
-- ============================================================================
create table if not exists public.ride_option_picks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  plan_date date not null,
  option_kind text not null check (option_kind in ('organized', 'club', 'solo')),
  ride_type text check (ride_type is null or ride_type in ('road', 'gravel', 'mtb', 'mixed')),
  title text not null,
  organizer text,
  source_url text,
  registration_url text,
  distance_mi numeric(6,1),
  elevation_ft integer,
  workout_intent text,
  why_it_fits text,
  plan_bundle_label text,
  event_id uuid references public.events (id) on delete set null,
  picked_at timestamptz not null default now()
);

create index if not exists ride_option_picks_user_date_idx
  on public.ride_option_picks (user_id, plan_date desc);

alter table public.ride_option_picks enable row level security;
alter table public.ride_option_picks force row level security;

drop policy if exists ride_option_picks_owner_all on public.ride_option_picks;
create policy ride_option_picks_owner_all on public.ride_option_picks
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- ============================================================================
-- 5. Extend delete_user_cloud_data(uuid) to cover new user-owned tables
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
  delete from public.ride_option_picks where user_id = p_uid;
  delete from public.rider_club_memberships where user_id = p_uid;
  delete from public.local_ride_results where user_id = p_uid;
  delete from public.plan_days where user_id = p_uid;
  delete from public.training_plans where user_id = p_uid;
  delete from public.events where user_id = p_uid;
  delete from public.goals where user_id = p_uid;
  delete from public.measurements where user_id = p_uid;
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

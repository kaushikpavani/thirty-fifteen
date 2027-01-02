-- Automatic ride sync tracking, Intervals.icu OAuth metadata, and max_power_w / calories on activities.
-- Strictly additive; all three tables already have RLS forced and are covered by export_my_data & delete_user_cloud_data.

alter table public.activities
  add column if not exists max_power_w integer check (max_power_w is null or max_power_w >= 0),
  add column if not exists calories integer check (calories is null or calories >= 0);

alter table public.daily_loop_prefs
  add column if not exists last_ride_sync_at timestamptz,
  add column if not exists last_ride_sync_source text;

alter table public.external_connections
  add column if not exists external_athlete_name text,
  add column if not exists connected_at timestamptz;

create index if not exists external_connections_provider_athlete_idx
  on public.external_connections (provider, external_athlete_id)
  where status = 'connected';

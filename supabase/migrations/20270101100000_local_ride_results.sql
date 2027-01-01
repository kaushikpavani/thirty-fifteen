-- Local group ride search results persisted per rider for the local-rides MCP card,
-- full data export, and complete account deletion.

create table if not exists public.local_ride_results (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  city text not null,
  location_source text not null default 'rider'
    check (location_source in ('device', 'memory', 'ip_guess', 'rider')),
  search_window text not null default 'next_14_days',
  title text not null,
  organizer text not null default 'Local cycling group',
  ride_date date not null,
  start_time text not null,
  start_location text not null,
  distance_mi numeric,
  elevation_ft numeric,
  pace text,
  level text,
  registration_required boolean,
  registration_url text,
  source_url text not null,
  notes text,
  dedupe_key text not null,
  raw_payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists local_ride_results_user_dedupe_uidx
  on public.local_ride_results (user_id, dedupe_key);

create index if not exists local_ride_results_user_date_idx
  on public.local_ride_results (user_id, ride_date asc);

alter table public.local_ride_results enable row level security;

drop policy if exists local_ride_results_owner_select on public.local_ride_results;
create policy local_ride_results_owner_select
  on public.local_ride_results for select
  using (user_id = auth.uid());

drop policy if exists local_ride_results_owner_insert on public.local_ride_results;
create policy local_ride_results_owner_insert
  on public.local_ride_results for insert
  with check (user_id = auth.uid());

drop policy if exists local_ride_results_owner_update on public.local_ride_results;
create policy local_ride_results_owner_update
  on public.local_ride_results for update
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists local_ride_results_owner_delete on public.local_ride_results;
create policy local_ride_results_owner_delete
  on public.local_ride_results for delete
  using (user_id = auth.uid());

-- Update delete_user_cloud_data so every user-owned table including local_ride_results is erased.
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
  delete from public.local_ride_results where user_id = p_uid;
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

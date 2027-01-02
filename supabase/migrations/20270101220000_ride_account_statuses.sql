-- Pedal Crew — Zero-credential Ride Account Automation Statuses on fcunibywhitwynpfxvuu.
-- Stores ONLY status flags (ready | needs_signin | not_used | not_set_up) and linked service names.
-- Never stores usernames, emails, passwords, cookies, or third-party tokens.

create table if not exists public.ride_account_statuses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  service text not null,
  service_label text not null,
  service_url text,
  capabilities text[] not null default '{}',
  status text not null default 'not_set_up'
    check (status in ('ready', 'needs_signin', 'not_used', 'not_set_up')),
  linked_to text[] not null default '{}',
  checked_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (user_id, service)
);

create index if not exists ride_account_statuses_user_idx
  on public.ride_account_statuses (user_id, status);

alter table public.ride_account_statuses enable row level security;
alter table public.ride_account_statuses force row level security;

drop policy if exists ride_account_statuses_owner_all on public.ride_account_statuses;
create policy ride_account_statuses_owner_all on public.ride_account_statuses
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Extend delete_user_cloud_data(uuid) to cover ride_account_statuses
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

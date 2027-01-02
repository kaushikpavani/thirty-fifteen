-- Per-second activity streams & raw file metadata (FIT/GPX/TCX), private storage bucket,
-- RLS, and updated delete_user_cloud_data RPC.

create table if not exists public.activity_streams (
  activity_id uuid primary key references public.activities (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  file_format text check (file_format in ('fit', 'gpx', 'tcx')),
  storage_path text,
  file_size_bytes integer check (file_size_bytes is null or file_size_bytes >= 0),
  sample_count integer not null default 0 check (sample_count >= 0),
  streams jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists activity_streams_user_created_idx
  on public.activity_streams (user_id, created_at desc);

alter table public.activity_streams enable row level security;
alter table public.activity_streams force row level security;

drop policy if exists activity_streams_owner_all on public.activity_streams;
create policy activity_streams_owner_all on public.activity_streams
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Private per-user storage bucket for original FIT/GPX/TCX files
insert into storage.buckets (id, name, public, file_size_limit)
values ('pedalcrew-activity-files', 'pedalcrew-activity-files', false, 15728640)
on conflict (id) do nothing;

drop policy if exists activity_files_owner_select on storage.objects;
create policy activity_files_owner_select on storage.objects
  for select to authenticated
  using (bucket_id = 'pedalcrew-activity-files' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists activity_files_owner_insert on storage.objects;
create policy activity_files_owner_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'pedalcrew-activity-files' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists activity_files_owner_delete on storage.objects;
create policy activity_files_owner_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'pedalcrew-activity-files' and (storage.foldername(name))[1] = auth.uid()::text);

-- Update delete_user_cloud_data so every user-owned table including activity_streams is erased.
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

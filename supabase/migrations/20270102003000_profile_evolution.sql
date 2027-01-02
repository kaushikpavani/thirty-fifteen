-- Pedal Crew Profile Evolution & Setup Versioning
-- 1. Adds setup_version, whats_new_seen_version, and field_provenance to rider_profiles
-- 2. Backfills setup_version (and whats_new_seen_version) for existing onboarded riders from their data
-- 3. Adds per-rider profile_question_log table with forced RLS
-- 4. Updates delete_user_cloud_data(uuid) to cover profile_question_log

alter table public.rider_profiles
  add column if not exists setup_version integer,
  add column if not exists whats_new_seen_version integer,
  add column if not exists field_provenance jsonb not null default '{}'::jsonb;

-- Backfill existing onboarded riders deterministically from their stored data:
--   4 = defaults-on (canonical v3+ goal AND completed on/after 2027-01-02 UTC)
--   3 = bike-neutral goal types (canonical v3+ goal)
--   2 = Quick Setup with age/sex
--   1 = original onboarding
update public.rider_profiles rp
set
  setup_version = case
    when exists (
      select 1
      from public.goals g
      where g.user_id = rp.user_id
        and (
          (g.measure_params is not null and g.measure_params ? 'onboarding_goal')
          or g.measure in ('distance', 'performance', 'fitness', 'consistency')
        )
    ) and rp.onboarding_completed_at >= '2027-01-02 00:00:00+00'::timestamptz then 4
    when exists (
      select 1
      from public.goals g
      where g.user_id = rp.user_id
        and (
          (g.measure_params is not null and g.measure_params ? 'onboarding_goal')
          or g.measure in ('distance', 'performance', 'fitness', 'consistency')
        )
    ) then 3
    when rp.age_range is not null or rp.sex is not null then 2
    else 1
  end,
  whats_new_seen_version = coalesce(
    rp.whats_new_seen_version,
    case
      when exists (
        select 1
        from public.goals g
        where g.user_id = rp.user_id
          and (
            (g.measure_params is not null and g.measure_params ? 'onboarding_goal')
            or g.measure in ('distance', 'performance', 'fitness', 'consistency')
          )
      ) and rp.onboarding_completed_at >= '2027-01-02 00:00:00+00'::timestamptz then 4
      when exists (
        select 1
        from public.goals g
        where g.user_id = rp.user_id
          and (
            (g.measure_params is not null and g.measure_params ? 'onboarding_goal')
            or g.measure in ('distance', 'performance', 'fitness', 'consistency')
          )
      ) then 3
      when rp.age_range is not null or rp.sex is not null then 2
      else 1
    end
  )
where rp.onboarding_completed_at is not null
  and rp.setup_version is null;

-- ============================================================================
-- Per-rider backfill question log (1 question/day cap + 30-day / 2-skip suppression)
-- ============================================================================
create table if not exists public.profile_question_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  field_id text not null,
  surface text not null,
  status text not null check (status in ('shown', 'answered', 'skipped')),
  asked_date date not null,
  shown_count integer not null default 1,
  skip_count integer not null default 0,
  last_shown_at timestamptz not null default now(),
  last_skipped_at timestamptz,
  next_eligible_at timestamptz,
  permanently_suppressed boolean not null default false,
  answered_at timestamptz,
  answer_value text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, field_id)
);

create index if not exists idx_profile_question_log_user_date
  on public.profile_question_log (user_id, asked_date desc);

create index if not exists idx_profile_question_log_user_status
  on public.profile_question_log (user_id, status);

alter table public.profile_question_log enable row level security;
alter table public.profile_question_log force row level security;

drop policy if exists "profile_question_log_select_own" on public.profile_question_log;
create policy "profile_question_log_select_own"
  on public.profile_question_log
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "profile_question_log_insert_own" on public.profile_question_log;
create policy "profile_question_log_insert_own"
  on public.profile_question_log
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "profile_question_log_update_own" on public.profile_question_log;
create policy "profile_question_log_update_own"
  on public.profile_question_log
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "profile_question_log_delete_own" on public.profile_question_log;
create policy "profile_question_log_delete_own"
  on public.profile_question_log
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.profile_question_log to authenticated;
grant all on public.profile_question_log to service_role;

-- ============================================================================
-- Update delete_user_cloud_data to include profile_question_log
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

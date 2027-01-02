-- Pedal Crew — Ride Prescriptions & Post-Ride Adherence on fcunibywhitwynpfxvuu.
-- Adds prescription storage to plan_days and ride_option_picks, plus adherence tracking on ride_option_picks.
-- Both tables already enforce ENABLE + FORCE RLS scoped to auth.uid() and are covered by export_my_data & delete_user_cloud_data.

alter table public.plan_days
  add column if not exists prescription jsonb;

alter table public.ride_option_picks
  add column if not exists prescription jsonb,
  add column if not exists adherence_status text
    check (adherence_status is null or adherence_status in ('on_target', 'over_cooked', 'under_target')),
  add column if not exists adherence_summary text,
  add column if not exists adherence_detail jsonb,
  add column if not exists matched_activity_id uuid references public.activities (id) on delete set null;

create index if not exists ride_option_picks_user_adherence_idx
  on public.ride_option_picks (user_id, adherence_status, plan_date desc)
  where adherence_status is not null;

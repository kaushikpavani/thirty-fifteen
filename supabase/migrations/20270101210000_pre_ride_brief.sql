-- Pedal Crew — Pre-Ride Briefing columns on fcunibywhitwynpfxvuu.
-- Extends existing tables (ride_option_picks, events, plan_days, daily_loop_prefs) so
-- existing ENABLE + FORCE RLS, export_my_data, and delete_user_cloud_data cover them automatically.

alter table public.ride_option_picks
  add column if not exists start_time_local text,
  add column if not exists start_location text,
  add column if not exists route_url text,
  add column if not exists route_data jsonb,
  add column if not exists day_before_brief_sent_at timestamptz,
  add column if not exists morning_weather_snapshot jsonb,
  add column if not exists morning_update_sent_at timestamptz;

alter table public.events
  add column if not exists route_url text,
  add column if not exists route_data jsonb,
  add column if not exists morning_weather_snapshot jsonb,
  add column if not exists morning_update_sent_at timestamptz;

alter table public.plan_days
  add column if not exists start_time_local text,
  add column if not exists start_location text,
  add column if not exists route_url text,
  add column if not exists route_data jsonb,
  add column if not exists day_before_brief_sent_at timestamptz,
  add column if not exists morning_weather_snapshot jsonb,
  add column if not exists morning_update_sent_at timestamptz;

alter table public.daily_loop_prefs
  add column if not exists pre_ride_email_enabled boolean not null default true;

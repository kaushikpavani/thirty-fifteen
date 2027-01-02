-- Pedal Crew — Defaults-on routine preference flags on fcunibywhitwynpfxvuu.
-- All coaching routines and emails default ON for new riders; opt-outs go through set_preferences.

alter table public.daily_loop_prefs
  add column if not exists morning_brief_routine_enabled boolean not null default true,
  add column if not exists evening_ride_check_routine_enabled boolean not null default true,
  add column if not exists weekend_preview_routine_enabled boolean not null default true;

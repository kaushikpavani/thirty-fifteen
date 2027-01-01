-- Add optional age_range and sex to rider_profiles for evidence-based HR zones,
-- masters recovery spacing / ramp caps, and fueling/iron guidance.
-- rider_profiles is already covered by USER_OWNED_TABLES, export_my_data, delete_user_cloud_data, and RLS.
alter table public.rider_profiles
  add column if not exists age_range text check (age_range in ('under_30', '30_39', '40_49', '50_59', '60_plus')),
  add column if not exists sex text check (sex in ('female', 'male', 'prefer_not_to_say'));

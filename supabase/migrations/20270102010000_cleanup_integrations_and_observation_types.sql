-- Batch 2 cleanup:
-- 1. Deduplicate observation_types to one canonical code per metric (weight, resting_hr, hrv_rmssd)
--    and remove non-approved integration types (dexa_scan, glucose, blood_panel).
--    (Verified 0 rows in public.observations before running.)
-- 2. Update source_priorities to approved sources only (intervals_icu, strava, garmin,
--    apple_health, google_health_connect, whoop, oura, manual).
-- 3. Update external_connections provider CHECK constraint (drop withings, add google_health_connect).

DELETE FROM public.source_priorities
WHERE type_code IN ('weight_kg', 'resting_hr_bpm', 'hrv_rmssd_ms', 'hrv_ms', 'dexa_scan', 'glucose', 'blood_panel');

DELETE FROM public.observation_types
WHERE code IN ('weight_kg', 'resting_hr_bpm', 'hrv_rmssd_ms', 'hrv_ms', 'dexa_scan', 'glucose', 'blood_panel');

INSERT INTO public.source_priorities (type_code, source_order, overlap_window_minutes) VALUES
  ('hrv_rmssd',          array['whoop', 'oura', 'garmin', 'apple_health', 'google_health_connect', 'intervals_icu', 'manual'], 720),
  ('resting_hr',         array['whoop', 'oura', 'garmin', 'apple_health', 'google_health_connect', 'intervals_icu', 'manual'], 720),
  ('sleep_session',      array['whoop', 'oura', 'garmin', 'apple_health', 'google_health_connect', 'intervals_icu', 'manual'], 720),
  ('sleep_hours',        array['whoop', 'oura', 'garmin', 'apple_health', 'google_health_connect', 'intervals_icu', 'manual'], 720),
  ('sleep_score',        array['whoop', 'oura', 'garmin', 'apple_health', 'google_health_connect', 'intervals_icu', 'manual'], 720),
  ('recovery_score',     array['whoop', 'oura', 'garmin', 'intervals_icu', 'manual'], 720),
  ('readiness_score',    array['oura', 'whoop', 'garmin', 'intervals_icu', 'manual'], 720),
  ('strain',             array['whoop', 'garmin', 'apple_health', 'google_health_connect', 'manual'], 1440),
  ('body_fat_pct',       array['garmin', 'apple_health', 'google_health_connect', 'manual'], 1440),
  ('lean_mass',          array['garmin', 'apple_health', 'google_health_connect', 'manual'], 1440),
  ('weight',             array['garmin', 'apple_health', 'google_health_connect', 'intervals_icu', 'manual'], 720),
  ('steps',              array['garmin', 'apple_health', 'google_health_connect', 'oura', 'whoop', 'manual'], 1440),
  ('vo2max',             array['garmin', 'apple_health', 'google_health_connect', 'intervals_icu', 'manual'], 1440),
  ('body_battery',       array['garmin', 'manual'], 720),
  ('stress_avg',         array['garmin', 'oura', 'whoop', 'manual'], 1440),
  ('training_readiness', array['garmin', 'oura', 'whoop', 'manual'], 720),
  ('hrv_status',         array['garmin', 'whoop', 'oura', 'manual'], 720),
  ('subjective_readiness', array['manual'], 720)
ON CONFLICT (type_code) DO UPDATE
  SET source_order = EXCLUDED.source_order,
      overlap_window_minutes = EXCLUDED.overlap_window_minutes,
      updated_at = now();

ALTER TABLE public.external_connections
  DROP CONSTRAINT IF EXISTS external_connections_provider_check;

ALTER TABLE public.external_connections
  ADD CONSTRAINT external_connections_provider_check
  CHECK (provider IN ('intervals_icu', 'strava', 'garmin', 'apple_health', 'google_health_connect', 'whoop', 'oura'));

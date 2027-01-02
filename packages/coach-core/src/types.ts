export type UnitSystem = 'imperial' | 'metric';
export type AgeRange = 'under_30' | '30_39' | '40_49' | '50_59' | '60_plus';
export type RiderSex = 'female' | 'male' | 'prefer_not_to_say';
export type RiderSegment = 'beginner' | 'enthusiast' | 'racer' | 'pro' | 'co_pilot';
export type TrainingPhilosophy = 'polarized' | 'pyramidal' | 'sweet_spot' | 'time_crunched' | 'co_pilot';
export type InvolvementLevel = 'week_by_week' | 'gentle_pings' | 'weekends_only';
export type ActivitySource =
  | 'manual'
  | 'thirty_fifteen'
  | 'strava'
  | 'garmin'
  | 'intervals_icu'
  | 'email_reply'
  | 'wahoo'
  | 'zwift'
  | 'apple_health'
  | 'whoop'
  | 'oura'
  | 'withings'
  | 'chat_import'
  | (string & {});
export type AuditActor = 'rider' | 'host_assistant' | 'system';
export type LoadMethod = 'tss' | 'hrtss' | 'trimp' | 'srpe' | 'none';
export type WorkoutType = 'rest' | 'easy' | 'moderate' | 'hard' | 'long' | 'event' | 'strength';
export type FuelDayType = 'easy' | 'moderate' | 'hard' | 'long' | 'race';
export type EventPriority = 'A' | 'B' | 'C';
export type RideType = 'road' | 'gravel' | 'mtb' | 'mixed';
export type RideTypeSource = 'rider' | 'inferred_history' | 'inferred_clubs';
export type FieldProvenanceSource = 'rider' | 'inferred' | 'converted' | 'default';

export interface FieldProvenanceEntry {
  source: FieldProvenanceSource;
  inferred_from?: string | null;
  updated_at: string;
}

export type ProfileQuestionSurface = 'today_brief' | 'ride_options' | 'local_rides' | 'pre_ride_brief';
export type ProfileQuestionStatus = 'shown' | 'answered' | 'skipped';

export interface ProfileQuestionLogRecord {
  id: string;
  user_id: string;
  field_id: string;
  surface: ProfileQuestionSurface | string;
  status: ProfileQuestionStatus;
  asked_date: string; // YYYY-MM-DD in rider local timezone
  shown_count: number;
  skip_count: number;
  last_shown_at: string;
  last_skipped_at?: string | null;
  next_eligible_at?: string | null;
  permanently_suppressed: boolean;
  answered_at?: string | null;
  answer_value?: string | null;
  created_at?: string;
  updated_at?: string;
}
export type RideOptionKind = 'organized' | 'club' | 'solo';

export interface RideMixPrefs {
  organized?: number;
  club?: number;
  solo?: number;
}

export interface RiderProfile {
  user_id: string;
  email?: string | null;
  display_name?: string | null;
  city?: string | null;
  timezone: string;
  unit_system: UnitSystem;
  segment: RiderSegment;
  philosophy: TrainingPhilosophy;
  involvement: InvolvementLevel;
  ftp_w?: number | null;
  max_hr_bpm?: number | null;
  resting_hr_bpm?: number | null;
  lthr_bpm?: number | null;
  weight_kg?: number | null;
  age_range?: AgeRange | null;
  sex?: RiderSex | null;
  weekly_hours_target?: number | null;
  availability?: Record<string, unknown>;
  gear?: Record<string, unknown>;
  ride_type?: RideType | null;
  ride_type_source?: RideTypeSource | null;
  ride_type_inferred_from?: Record<string, unknown>;
  ride_mix_prefs?: RideMixPrefs;
  my_clubs?: string[];
  verified_email_aliases?: string[];
  onboarding_completed_at?: string | null;
  setup_version?: number | null;
  whats_new_seen_version?: number | null;
  field_provenance?: Record<string, FieldProvenanceEntry>;
  ftp_derived_version?: string | null;
  ftp_derived_at?: string | null;
}

export interface ActivityRecord {
  id: string;
  user_id: string;
  source: ActivitySource;
  source_record_id?: string | null;
  dedup_group_id?: string | null;
  is_primary?: boolean;
  started_at: string;
  local_date: string; // YYYY-MM-DD
  sport: string;
  indoor: boolean;
  title?: string | null;
  tags: string[];
  duration_s: number;
  moving_s?: number | null;
  distance_m?: number | null;
  elevation_gain_m?: number | null;
  avg_speed_mps?: number | null;
  rpe?: number | null;
  has_power: boolean;
  has_hr: boolean;
  has_cadence: boolean;
  has_gps: boolean;
  has_rpe: boolean;
  avg_power_w?: number | null;
  np_w?: number | null;
  max_power_w?: number | null;
  calories?: number | null;
  if_ratio?: number | null;
  tss?: number | null;
  peak_5s_w?: number | null;
  peak_1m_w?: number | null;
  peak_5m_w?: number | null;
  peak_20m_w?: number | null;
  peak_60m_w?: number | null;
  eftp_w?: number | null;
  avg_hr_bpm?: number | null;
  max_hr_bpm?: number | null;
  hr_tss?: number | null;
  trimp?: number | null;
  avg_cadence_rpm?: number | null;
  efficiency_factor?: number | null;
  aerobic_decoupling_pct?: number | null;
  session_rpe_load?: number | null;
  primary_load?: number | null;
  load_method: LoadMethod;
  power_zone_seconds?: Record<string, number> | null;
  hr_zone_seconds?: Record<string, number> | null;
  notes?: string | null;
  raw_payload?: Record<string, unknown> | null;
  ingested_at?: string;
  actor?: AuditActor;
  derived_version?: string | null;
  derived_at?: string | null;
}

export interface PowerCurvePoint {
  activity_id: string;
  user_id: string;
  duration_s: number;
  watts: number;
}

export interface ActivityLap {
  id: string;
  activity_id: string;
  user_id: string;
  lap_index: number;
  duration_s: number;
  distance_m?: number | null;
  avg_power_w?: number | null;
  avg_hr_bpm?: number | null;
  avg_cadence_rpm?: number | null;
  lap_type: 'warmup' | 'work' | 'recovery' | 'cooldown' | 'lap';
}

export interface DailyTrainingLoad {
  user_id: string;
  local_date: string;
  total_duration_s: number;
  total_distance_m: number;
  primary_load: number;
  load_method: LoadMethod;
  ctl: number;
  atl: number;
  tsb: number;
  derived_version?: string | null;
  derived_at?: string | null;
}

export type ObservationValueKind = 'numeric' | 'json' | 'text' | 'boolean';
export type ObservationSpanKind = 'instant' | 'interval';
export type ObservationAggregation = 'sum' | 'avg' | 'last' | 'min' | 'max' | 'duration' | 'none';

export interface ObservationTypeRecord {
  code: string;
  category: string;
  label: string;
  value_kind: ObservationValueKind;
  span_kind: ObservationSpanKind;
  aggregation: ObservationAggregation;
  canonical_unit?: string | null;
  allowed_units?: Record<string, { scale: number; offset?: number }>;
  component_schema?: Record<string, unknown> | null;
  min_value?: number | null;
  max_value?: number | null;
  description?: string | null;
}

export interface ObservationRecord {
  id: string;
  user_id: string;
  type_code: string;
  start_at: string;
  end_at?: string | null;
  local_date: string;
  value_num?: number | null;
  value_json?: Record<string, unknown> | null;
  value_text?: string | null;
  value_bool?: boolean | null;
  unit?: string | null;
  original_value?: number | null;
  original_unit?: string | null;
  source: string;
  source_record_id?: string | null;
  device?: string | null;
  confidence: number;
  is_primary: boolean;
  dedupe_key: string;
  legacy_measurement_id?: string | null;
  raw_payload?: Record<string, unknown> | null;
  raw_file_path?: string | null;
  metadata?: Record<string, unknown>;
  actor?: AuditActor;
  ingested_at?: string;
  schema_version?: number;
  created_at?: string;
  updated_at?: string;
}

export interface SourcePriorityRecord {
  type_code: string;
  source_order: string[];
  overlap_window_minutes: number;
  updated_at?: string;
}

export interface UserSourcePriorityRecord {
  user_id: string;
  type_code: string;
  source_order: string[];
  updated_at?: string;
}

export interface MeasurementRecord {
  id: string;
  user_id: string;
  local_date: string;
  recorded_at: string;
  type_code: string;
  value?: number | null;
  unit?: string | null;
  text_value?: string | null;
  source: string;
  source_record_id?: string | null;
  raw_payload?: Record<string, unknown> | null;
  ingested_at?: string;
  metadata?: Record<string, unknown>;
  actor?: AuditActor;
}

export interface AuditEventRecord {
  id: string;
  user_id: string;
  at: string;
  event_type: string;
  source: string;
  actor: AuditActor;
  client_name?: string | null;
  tool_name?: string | null;
  entity_type?: string | null;
  entity_id?: string | null;
  detail?: Record<string, unknown>;
}

export interface GoalRecord {
  id: string;
  user_id: string;
  title: string;
  measure: string;
  measure_params?: Record<string, unknown>;
  baseline?: number | null;
  target?: number | null;
  deadline?: string | null;
  priority: number;
  why?: string | null;
  status: 'active' | 'paused' | 'completed' | 'archived';
}

export interface EventRecord {
  id: string;
  user_id: string;
  title: string;
  event_date: string;
  start_time_local?: string | null;
  distance_m?: number | null;
  elevation_gain_m?: number | null;
  start_location?: string | null;
  source_url?: string | null;
  priority: EventPriority;
  route_url?: string | null;
  route_data?: RideRouteData | null;
  day_before_brief_sent_at?: string | null;
  morning_weather_snapshot?: WeatherSnapshot | null;
  morning_update_sent_at?: string | null;
  status: 'planned' | 'completed' | 'cancelled';
}


export interface RouteSegment {
  name: string;
  distance_mi?: number | null;
  distance_km?: number | null;
  elevation_ft?: number | null;
  elevation_m?: number | null;
  grade_pct?: number | null;
}

export interface PaceGroup {
  name: string;
  min_mph?: number | null;
  max_mph?: number | null;
  min_kph?: number | null;
  max_kph?: number | null;
  description?: string | null;
}

export type PrescriptionMetricBasis = 'power' | 'power_estimated' | 'hr' | 'hr_estimated' | 'rpe_speed';
export type AdherenceStatus = 'on_target' | 'over_cooked' | 'under_target';

export interface RidePrescriptionBlock {
  label: string;
  detail: string;
  segment_name?: string | null;
}

export interface RecommendedPaceGroup {
  name: string;
  speed_range: string;
  min_mph?: number | null;
  max_mph?: number | null;
  reason: string;
}

export interface RidePrescription {
  metric_basis: PrescriptionMetricBasis;
  primary_zone: string;
  headline: string;
  target_range: {
    label: string;
    low?: number | null;
    high?: number | null;
    unit: string;
    estimated?: boolean;
  };
  rpe_range: string;
  blocks: RidePrescriptionBlock[];
  recommended_pace_group?: RecommendedPaceGroup | null;
  guardrails: string[];
  fueling_cue: string;
  adherence_nudge?: string | null;
}

export interface PrescriptionAdherence {
  status: AdherenceStatus;
  line: string;
  detail: Record<string, unknown>;
}

export interface RecentAdherenceRecord {
  plan_date: string;
  status: AdherenceStatus;
  workout_intent?: string | null;
}

export interface PlanDay {
  local_date: string;
  workout_title: string;
  workout_type: WorkoutType;
  target_duration_min: number;
  fuel_day_type: FuelDayType;
  linked_event_id?: string | null;
  notes?: string | null;
  prescription?: RidePrescription | null;
  start_time_local?: string | null;
  start_location?: string | null;
  route_url?: string | null;
  route_data?: RideRouteData | null;
  day_before_brief_sent_at?: string | null;
  morning_weather_snapshot?: WeatherSnapshot | null;
  morning_update_sent_at?: string | null;
  readiness_adjustment?: ReadinessAdjustmentRecord | null;
}

export interface TrainingPlan {
  id?: string;
  user_id: string;
  week_start: string; // Monday YYYY-MM-DD
  philosophy: TrainingPhilosophy;
  involvement: InvolvementLevel;
  target_hours: number;
  summary: string;
  locked_by_human_coach: boolean;
  days: PlanDay[];
}

export type NextAction =
  | {
      type: 'upload_to_strava';
      fit_url: string;
      target_url: string;
      title: string;
      description: string;
    }
  | {
      type: 'register_for_event' | 'cancel_event_registration';
      url: string;
      event_title: string;
      event_date: string;
    }
  | {
      type: 'open_settings' | 'open_insights';
      url: string;
      label: string;
    }
  | { type: 'save_route_to_strava_or_garmin'; url: string; route_title: string; plan_date?: string }
  | { type: 'send_route_to_garmin'; gpx_url?: string | null; route_url?: string | null; route_title: string; plan_date?: string; label: string }
  | { type: 'chat_app_pull_rides'; provider: string; target_tool: 'log_activity'; batch_supported: boolean; deduped: boolean; label: string };

export interface RoutePoint {
  lat: number;
  lon: number;
  ele_m?: number | null;
}

export interface RefillStop {
  name: string;
  distance_mi?: number | null;
  distance_km?: number | null;
  notes?: string | null;
}

export interface RideRouteData {
  lat?: number | null;
  lon?: number | null;
  points?: RoutePoint[] | null;
  waypoints?: string[] | null;
  where_it_goes?: string | null;
  segments?: RouteSegment[] | null;
  refill_stops?: RefillStop[] | null;
  bearing_out_deg?: number | null;
}

export interface WeatherSnapshot {
  temp_start_c: number;
  wind_max_kmh: number;
  precip_prob_max: number;
  fetched_at: string;
}

export interface WeatherPointForecast {
  label: 'Start' | 'Midpoint' | 'Finish';
  time_local: string; // HH:MM
  temp_c: number;
  feels_like_c: number;
  wind_speed_kmh: number;
  wind_direction_deg: number;
  wind_cardinal: string;
  precip_prob_pct: number;
}

export interface RideWeatherWindow {
  location_label: string;
  date: string;
  sunrise_local?: string | null; // HH:MM
  sunset_local?: string | null; // HH:MM
  start: WeatherPointForecast;
  midpoint: WeatherPointForecast;
  finish: WeatherPointForecast;
  headwind_note?: string | null;
}

export interface MorningWeatherChange {
  changed: boolean;
  summary: string;
  reasons: string[];
}

export type ReadinessStatus = 'green' | 'yellow' | 'red';
export type ReadinessConfidence = 'high' | 'medium' | 'low';
export type ReadinessAction = 'as_planned' | 'optional_addon' | 'downgrade_z2' | 'shorten' | 'recovery_or_rest';

export interface ReadinessSignalDetail {
  source: string;
  value: number | string;
  unit?: string | null;
  baseline_mean?: number | null;
  baseline_sd?: number | null;
  rolling_7d_mean?: number | null;
  baseline_days: number;
  z_score?: number | null;
  delta?: number | null;
  display_label: string;
}

export interface ReadinessAdjustmentRecord {
  applied: boolean;
  kept_original: boolean;
  status: ReadinessStatus;
  reason: string;
  derived_version: string;
  applied_at: string;
  original_workout_title: string;
  original_workout_type: WorkoutType;
  original_target_duration_min: number;
  original_fuel_day_type: FuelDayType;
  original_notes?: string | null;
  original_prescription?: RidePrescription | null;
}

export interface DailyReadinessRecord {
  id?: string;
  user_id: string;
  local_date: string;
  status: ReadinessStatus;
  score: number | null;
  confidence: ReadinessConfidence;
  baseline_days: number;
  primary_source: string;
  headline: string;
  reasons: string[];
  signals: Record<string, ReadinessSignalDetail>;
  recommended_action: ReadinessAction;
  adjustment_applied: boolean;
  rider_kept_original: boolean;
  derived_version: string;
  derived_at: string;
}

export interface PreRideBrief {
  date: string;
  unit_system: UnitSystem;
  is_key_ride: boolean;
  readiness?: DailyReadinessRecord | null;
  ride: {
    title: string;
    kind: RideOptionKind | 'event' | 'plan';
    organizer?: string | null;
    start_time_local?: string | null;
    start_location?: string | null;
    registration_url?: string | null;
    route_url?: string | null;
    source_url?: string | null;
    workout_intent?: string | null;
  };
  route: {
    distance_m?: number | null;
    elevation_gain_m?: number | null;
    expected_duration_min: number;
    expected_speed_mps?: number | null;
    key_climbs: Array<{
      name: string;
      marker_label?: string | null;
      grade_label?: string | null;
    }>;
    refill_stops: Array<{
      name: string;
      marker_label?: string | null;
      notes?: string | null;
    }>;
    where_it_goes?: string | null;
    waypoints: string[];
    missing_route_details: boolean;
    has_map: boolean;
    route_map_url?: string | null;
    gpx_download_url?: string | null;
    bearing_out_deg?: number | null;
  };
  prescription: RidePrescription | null;
  weather: RideWeatherWindow | null;
  kit_advice: string[];
  night_before: {
    dinner_carbs_cue: string;
    hydration_cue: string;
    sleep_target_local: string;
  };
  bike_check: string[];
  morning: {
    wake_time_local: string;
    breakfast_time_local: string;
    breakfast_examples: string;
    leave_time_local?: string | null;
  };
  warm_up: string;
  on_bike_fueling: {
    carbs_g_hr: number;
    fluid_ml_hr: number;
    sodium_mg_hr?: number | null;
    timing_cues: string;
  };
  morning_weather_change?: MorningWeatherChange | null;
}

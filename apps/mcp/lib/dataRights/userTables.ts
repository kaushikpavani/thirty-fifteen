/**
 * Single source of truth for every user-owned table in the shared fcunibywhitwynpfxvuu
 * Supabase project (both Pedal Crew and 30/15 Coach tables).
 *
 * Guarded by tests/dataRightsCoverage.test.ts: if a new migration adds a table with
 * user_id (or id referencing auth.users), tests fail until it is added here, covered
 * in export_my_data, covered in delete_user_cloud_data, and protected by RLS.
 */

export const PEDAL_CREW_USER_TABLES = [
  'rider_profiles',
  'activities',
  'activity_power_curve',
  'activity_laps',
  'activity_streams',
  'daily_training_load',
  'daily_readiness',
  'observations',
  'user_source_priorities',
  'goals',
  'events',
  'training_plans',
  'plan_days',
  'external_connections',
  'ride_account_statuses',
  'local_ride_results',
  'rider_club_memberships',
  'ride_option_picks',
  'profile_question_log',
  'daily_loop_prefs',
  'daily_loop_sends',
  'mcp_write_idempotency',
  'audit_events',
] as const;

export const THIRTY_FIFTEEN_USER_TABLES = [
  'profiles',
  'devices',
  'app_events',
  'workout_sessions',
  'app_feedback',
  'connections',
  'imported_activities',
] as const;

export const USER_OWNED_TABLES = [
  ...PEDAL_CREW_USER_TABLES,
  ...THIRTY_FIFTEEN_USER_TABLES,
] as const;

export type UserOwnedTableName = (typeof USER_OWNED_TABLES)[number];

/** Shared read-only reference / catalog tables (not user-owned). */
export const CATALOG_TABLES = ['observation_types', 'source_priorities', 'mcp_view_telemetry', 'local_clubs'] as const;

/** Maps every user-owned table to its top-level key inside data.json of export_my_data. */
export const EXPORT_KEY_BY_TABLE: Record<UserOwnedTableName, string> = {
  rider_profiles: 'rider_profiles',
  activities: 'activities',
  activity_power_curve: 'activity_power_curve',
  activity_laps: 'activity_laps',
  activity_streams: 'activity_streams',
  daily_training_load: 'daily_training_load',
  daily_readiness: 'daily_readiness',
  observations: 'observations',
  user_source_priorities: 'user_source_priorities',
  goals: 'goals',
  events: 'events',
  training_plans: 'training_plans',
  plan_days: 'plan_days',
  external_connections: 'external_connections',
  ride_account_statuses: 'ride_account_statuses',
  local_ride_results: 'local_ride_results',
  rider_club_memberships: 'rider_club_memberships',
  ride_option_picks: 'ride_option_picks',
  profile_question_log: 'profile_question_log',
  daily_loop_prefs: 'daily_loop_prefs',
  daily_loop_sends: 'daily_loop_sends',
  mcp_write_idempotency: 'mcp_write_idempotency',
  audit_events: 'audit_events',
  profiles: 'thirty_fifteen_profiles',
  devices: 'thirty_fifteen_devices',
  app_events: 'thirty_fifteen_app_events',
  workout_sessions: 'thirty_fifteen_workout_sessions',
  app_feedback: 'thirty_fifteen_app_feedback',
  connections: 'thirty_fifteen_connections',
  imported_activities: 'thirty_fifteen_imported_activities',
};

/** Columns that must be stripped before exporting a user's rows. */
export const REDACTED_EXPORT_COLUMNS: Partial<Record<UserOwnedTableName, readonly string[]>> = {
  external_connections: ['encrypted_credentials'],
};

export function sanitizeExportRows(
  table: UserOwnedTableName,
  rows: Record<string, unknown>[]
): Record<string, unknown>[] {
  const redact = REDACTED_EXPORT_COLUMNS[table];
  if (!redact || redact.length === 0) return rows;
  return rows.map((row) => {
    const copy = { ...row };
    for (const col of redact) {
      delete copy[col];
    }
    return copy;
  });
}

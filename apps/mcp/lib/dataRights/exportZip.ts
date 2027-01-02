import { zipSync, strToU8 } from 'fflate';
import { BRAND } from '@pedalcrew/coach-core';
import { sanitizeExportRows, USER_OWNED_TABLES } from './userTables';

export const EXPORT_FORMAT = 'pedalcrew-export';
export const EXPORT_FORMAT_VERSION = 2;

export interface ExportBundleInput {
  exported_at?: string;
  user_id?: string;
  // Pedal Crew tables
  rider_profiles: Record<string, unknown>[];
  activities: Record<string, unknown>[];
  activity_power_curve: Record<string, unknown>[];
  activity_laps: Record<string, unknown>[];
  activity_streams: Record<string, unknown>[];
  daily_training_load: Record<string, unknown>[];
  daily_readiness?: Record<string, unknown>[];
  observations: Record<string, unknown>[];
  user_source_priorities?: Record<string, unknown>[];
  observation_types?: Record<string, unknown>[];
  goals: Record<string, unknown>[];
  events: Record<string, unknown>[];
  training_plans: Record<string, unknown>[];
  plan_days: Record<string, unknown>[];
  external_connections: Record<string, unknown>[];
  ride_account_statuses?: Record<string, unknown>[];
  local_ride_results: Record<string, unknown>[];
  rider_club_memberships: Record<string, unknown>[];
  ride_option_picks: Record<string, unknown>[];
  profile_question_log: Record<string, unknown>[];
  daily_loop_prefs: Record<string, unknown>[];
  daily_loop_sends: Record<string, unknown>[];
  mcp_write_idempotency: Record<string, unknown>[];
  audit_events: Record<string, unknown>[];
  // 30/15 Coach tables (shared account)
  thirty_fifteen_profiles: Record<string, unknown>[];
  thirty_fifteen_devices: Record<string, unknown>[];
  thirty_fifteen_app_events: Record<string, unknown>[];
  thirty_fifteen_workout_sessions: Record<string, unknown>[];
  thirty_fifteen_app_feedback: Record<string, unknown>[];
  thirty_fifteen_connections: Record<string, unknown>[];
  thirty_fifteen_imported_activities: Record<string, unknown>[];
}

function escapeCsvCell(val: unknown): string {
  if (val === null || val === undefined) return '';
  const s = typeof val === 'object' ? JSON.stringify(val) : String(val);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function toCsv(rows: Record<string, unknown>[]): string {
  if (rows.length === 0) return '';
  const headers = Array.from(new Set(rows.flatMap((r) => Object.keys(r))));
  const lines = [headers.join(',')];
  for (const r of rows) {
    lines.push(headers.map((h) => escapeCsvCell(r[h])).join(','));
  }
  return lines.join('\n') + '\n';
}

export function buildExportDocument(bundle: ExportBundleInput): Record<string, unknown> {
  const exportedAt = bundle.exported_at ?? new Date().toISOString();
  const sanitizedConnections = sanitizeExportRows('external_connections', bundle.external_connections);

  return {
    format: EXPORT_FORMAT,
    format_version: EXPORT_FORMAT_VERSION,
    exported_at: exportedAt,
    user_id: bundle.user_id ?? null,
    tables_included: [...USER_OWNED_TABLES],
    // Convenience alias for the primary profile row
    profile: bundle.rider_profiles[0] ?? null,
    // Every user-owned table (Pedal Crew)
    rider_profiles: bundle.rider_profiles,
    activities: bundle.activities,
    activity_power_curve: bundle.activity_power_curve,
    activity_laps: bundle.activity_laps,
    activity_streams: bundle.activity_streams ?? [],
    daily_training_load: bundle.daily_training_load,
    daily_readiness: bundle.daily_readiness ?? [],
    observations: bundle.observations,
    user_source_priorities: bundle.user_source_priorities ?? [],
    observation_types: bundle.observation_types ?? [],
    goals: bundle.goals,
    events: bundle.events,
    training_plans: bundle.training_plans,
    plan_days: bundle.plan_days,
    external_connections: sanitizedConnections,
    ride_account_statuses: bundle.ride_account_statuses ?? [],
    local_ride_results: bundle.local_ride_results,
    rider_club_memberships: bundle.rider_club_memberships ?? [],
    ride_option_picks: bundle.ride_option_picks ?? [],
    profile_question_log: bundle.profile_question_log ?? [],
    daily_loop_prefs: bundle.daily_loop_prefs,
    daily_loop_sends: bundle.daily_loop_sends,
    mcp_write_idempotency: bundle.mcp_write_idempotency,
    audit_events: bundle.audit_events,
    // Every user-owned table (30/15 Coach)
    thirty_fifteen_profiles: bundle.thirty_fifteen_profiles,
    thirty_fifteen_devices: bundle.thirty_fifteen_devices,
    thirty_fifteen_app_events: bundle.thirty_fifteen_app_events,
    thirty_fifteen_workout_sessions: bundle.thirty_fifteen_workout_sessions,
    thirty_fifteen_app_feedback: bundle.thirty_fifteen_app_feedback,
    thirty_fifteen_connections: bundle.thirty_fifteen_connections,
    thirty_fifteen_imported_activities: bundle.thirty_fifteen_imported_activities,
  };
}

/**
 * Builds an owner-only ZIP archive containing complete JSON + CSV exports of all
 * Pedal Crew and 30/15 Coach user-owned tables + README.
 */
export function buildUserExportZip(bundle: ExportBundleInput): Uint8Array {
  const doc = buildExportDocument(bundle);
  const readme = [
    `# ${BRAND.name} Complete Data Export`,
    '',
    `Exported: ${String(doc.exported_at)}`,
    `Format: ${EXPORT_FORMAT} v${EXPORT_FORMAT_VERSION}`,
    `Support: ${BRAND.supportEmail}`,
    '',
    'Files included:',
    '- data.json: Complete structured JSON export of all ${USER_OWNED_TABLES.length} user-owned tables across Pedal Crew and 30/15 Coach, including raw source payloads and your append-only audit event log.',
    '- CSV tables: activities.csv, activity_power_curve.csv, activity_laps.csv, daily_training_load.csv, daily_readiness.csv, observations.csv, goals.csv, events.csv, training_plans.csv, plan_days.csv, audit_events.csv, thirty_fifteen_workout_sessions.csv.',
    '',
    'Privacy notes:',
    '- Raw inbound email bodies are never stored by Pedal Crew and therefore are not present in this archive.',
    '- Encrypted credentials (if any legacy row exists) are redacted from external_connections.',
  ].join('\n');

  const files: Record<string, Uint8Array> = {
    'README.txt': strToU8(readme),
    'data.json': strToU8(JSON.stringify(doc, null, 2)),
    'activities.csv': strToU8(toCsv(bundle.activities)),
    'activity_power_curve.csv': strToU8(toCsv(bundle.activity_power_curve)),
    'activity_laps.csv': strToU8(toCsv(bundle.activity_laps)),
    'daily_training_load.csv': strToU8(toCsv(bundle.daily_training_load)),
    'daily_readiness.csv': strToU8(toCsv(bundle.daily_readiness ?? [])),
    'observations.csv': strToU8(toCsv(bundle.observations)),
    'goals.csv': strToU8(toCsv(bundle.goals)),
    'events.csv': strToU8(toCsv(bundle.events)),
    'local_ride_results.csv': strToU8(toCsv(bundle.local_ride_results)),
    'training_plans.csv': strToU8(toCsv(bundle.training_plans)),
    'plan_days.csv': strToU8(toCsv(bundle.plan_days)),
    'audit_events.csv': strToU8(toCsv(bundle.audit_events)),
    'thirty_fifteen_workout_sessions.csv': strToU8(toCsv(bundle.thirty_fifteen_workout_sessions)),
  };

  return zipSync(files, { level: 6 });
}

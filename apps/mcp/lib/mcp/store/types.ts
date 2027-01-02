import type {
  ActivityRecord,
  AdherenceStatus,
  AuditActor,
  AuditEventRecord,
  DailyReadinessRecord,
  DailyTrainingLoad,
  EventRecord,
  GoalRecord,
  MeasurementRecord,
  ObservationRecord,
  ObservationTypeRecord,
  PowerCurvePoint,
  PreRideBrief,
  ProfileQuestionLogRecord,
  RiderProfile,
  RideRouteData,
  TrainingPlan,
  WeatherSnapshot,
} from '@pedalcrew/coach-core';
import type { ExportBundleInput } from '../../dataRights/exportZip';
import type { CanonicalObservationInput } from '../../ingest/adapters';
import type { RideAccountCapability, RideAccountServiceStatus, RideAccountStatusRecord } from '../accountSetup';
import type {
  LocalClubRecord,
  RideOptionPickRecord,
  RiderClubMembershipRecord,
  SingleRideType,
} from '../rideOptions';

export function observationToMeasurement(o: ObservationRecord): MeasurementRecord {
  return {
    id: o.id,
    user_id: o.user_id,
    local_date: o.local_date,
    recorded_at: o.start_at,
    type_code: o.type_code,
    value: o.value_num ?? null,
    unit: o.unit ?? null,
    text_value: o.value_text ?? null,
    source: o.source,
    source_record_id: o.source_record_id ?? null,
    raw_payload: o.raw_payload ?? null,
    ingested_at: o.ingested_at,
    metadata: o.metadata,
    actor: o.actor,
  };
}

export interface DailyLoopPrefs {
  user_id: string;
  brief_time_local: string;
  email_fallback_enabled: boolean;
  fallback_delay_min: number;
  weekly_email_enabled: boolean;
  weekly_digest_enabled: boolean;
  pre_ride_email_enabled?: boolean;
  morning_brief_routine_enabled?: boolean;
  evening_ride_check_routine_enabled?: boolean;
  weekend_preview_routine_enabled?: boolean;
  paused_until?: string | null;
  unanswered_nudges: number;
  last_brief_viewed_at?: string | null;
  last_ride_sync_at?: string | null;
  last_ride_sync_source?: string | null;
}

export interface ExternalConnectionRow {
  provider: string;
  status: string;
  external_athlete_id?: string | null;
  external_athlete_name?: string | null;
  connected_at?: string | null;
  last_synced_at?: string | null;
  last_error?: string | null;
}

export interface LocalRideResultRecord {
  id: string;
  user_id: string;
  city: string;
  location_source: 'device' | 'memory' | 'ip_guess' | 'rider';
  search_window: string;
  title: string;
  organizer: string;
  ride_date: string;
  start_time: string;
  start_location: string;
  distance_mi: number | null;
  elevation_ft: number | null;
  pace: string | null;
  level: string | null;
  registration_required: boolean | null;
  registration_url: string | null;
  source_url: string;
  notes: string | null;
  dedupe_key: string;
  raw_payload: Record<string, unknown>;
  created_at?: string;
  updated_at?: string;
}

export interface PedalCrewStore {
  userId: string;
  userEmail: string | null;
  userDisplayName?: string | null;
  getProfile(): Promise<RiderProfile>;
  upsertProfile(patch: Partial<RiderProfile>): Promise<RiderProfile>;
  listActivities(limit?: number): Promise<ActivityRecord[]>;
  getActivityById(id: string): Promise<ActivityRecord | null>;
  insertActivity(activity: Omit<ActivityRecord, 'id'>, powerCurve?: Array<{ duration_s: number; watts: number }>): Promise<ActivityRecord>;
  updateActivity(id: string, patch: Partial<ActivityRecord>, powerCurve?: Array<{ duration_s: number; watts: number }>): Promise<ActivityRecord>;
  saveActivityStream(input: {
    activity_id: string;
    file_format: 'fit' | 'gpx' | 'tcx';
    rawBytes?: Uint8Array;
    sample_count: number;
    streams: Record<string, unknown>;
  }): Promise<{ storage_path: string | null }>;
  recordRideSync(source: string): Promise<string>;
  revokeIntervalsOAuth(): Promise<{ revokedRemote: boolean }>;
  listPowerCurve(): Promise<PowerCurvePoint[]>;
  listDailyLoad(): Promise<DailyTrainingLoad[]>;
  getDailyReadiness(localDate: string): Promise<DailyReadinessRecord | null>;
  listDailyReadiness(limit?: number): Promise<DailyReadinessRecord[]>;
  upsertDailyReadiness(record: Omit<DailyReadinessRecord, 'id' | 'user_id'>): Promise<DailyReadinessRecord>;
  listObservations(opts?: { typeCode?: string; primaryOnly?: boolean; limit?: number }): Promise<ObservationRecord[]>;
  upsertObservations(items: CanonicalObservationInput[]): Promise<{ saved: ObservationRecord[]; deduped: number; primaryChanged: number }>;
  listObservationTypes(): Promise<ObservationTypeRecord[]>;
  getSourcePriorities(): Promise<Record<string, { source_order: string[]; overlap_window_minutes: number }>>;
  setUserSourcePriority(typeCode: string, sourceOrder: string[]): Promise<void>;
  recomputeDerivedMetrics(): Promise<{ activitiesUpdated: number; loadDaysUpdated: number; derivedVersion: string }>;
  listMeasurements(limit?: number): Promise<MeasurementRecord[]>;
  insertMeasurement(m: Omit<MeasurementRecord, 'id' | 'recorded_at'>): Promise<MeasurementRecord>;
  listGoals(): Promise<GoalRecord[]>;
  upsertGoal(g: Partial<GoalRecord> & { title: string; measure: string }): Promise<GoalRecord>;
  listEvents(): Promise<EventRecord[]>;
  upsertEvent(ev: Partial<EventRecord> & { title: string; event_date: string }): Promise<EventRecord>;
  cancelEvent(eventId: string): Promise<EventRecord | null>;
  saveLocalRideResults(rides: Array<Omit<LocalRideResultRecord, 'id' | 'user_id' | 'created_at' | 'updated_at'>>): Promise<LocalRideResultRecord[]>;
  listLocalRideResults(city?: string): Promise<LocalRideResultRecord[]>;
  listLocalClubs(areaKey: string): Promise<LocalClubRecord[]>;
  upsertLocalClubs(clubs: Array<Omit<LocalClubRecord, 'id'>>): Promise<LocalClubRecord[]>;
  listClubMemberships(): Promise<RiderClubMembershipRecord[]>;
  upsertClubMembership(input: {
    club_id?: string | null;
    club_name: string;
    club_url?: string | null;
    calendar_url?: string | null;
    ride_types?: SingleRideType[];
    source?: string;
    status?: 'active' | 'muted';
  }): Promise<RiderClubMembershipRecord>;
  listRideOptionPicks(opts?: { fromDate?: string; limit?: number }): Promise<RideOptionPickRecord[]>;
  listRideAccountStatuses(): Promise<RideAccountStatusRecord[]>;
  listProfileQuestionLog(): Promise<ProfileQuestionLogRecord[]>;
  upsertProfileQuestionLog(
    input: Omit<ProfileQuestionLogRecord, 'id' | 'user_id' | 'created_at' | 'updated_at'>
  ): Promise<ProfileQuestionLogRecord>;
  sendPreRideBriefEmailNow(brief: PreRideBrief): Promise<{ sent: boolean; alreadySent?: boolean; to: string | null; skippedReason?: string }>;
  upsertRideAccountStatus(input: {
    service: string;
    service_label: string;
    service_url?: string | null;
    capabilities?: RideAccountCapability[];
    status: RideAccountServiceStatus;
    linked_to?: string[];
    checked_at?: string | null;
  }): Promise<RideAccountStatusRecord>;
  saveRideOptionPick(input: Omit<RideOptionPickRecord, 'id' | 'user_id' | 'picked_at'>): Promise<RideOptionPickRecord>;
  updateRideOptionPickDetails(
    pickId: string,
    patch: {
      title?: string;
      start_time_local?: string | null;
      start_location?: string | null;
      distance_mi?: number | null;
      elevation_ft?: number | null;
      route_url?: string | null;
      route_data?: RideRouteData | null;
      day_before_brief_sent_at?: string | null;
      morning_weather_snapshot?: WeatherSnapshot | null;
      morning_update_sent_at?: string | null;
    }
  ): Promise<RideOptionPickRecord | null>;
  updateRideOptionPickAdherence(
    pickId: string,
    patch: {
      adherence_status: AdherenceStatus;
      adherence_summary: string;
      adherence_detail: Record<string, unknown>;
      matched_activity_id: string;
    }
  ): Promise<void>;
  getTrainingPlan(weekStart: string): Promise<TrainingPlan | null>;
  saveTrainingPlan(plan: TrainingPlan): Promise<TrainingPlan>;
  getPrefs(): Promise<DailyLoopPrefs>;
  upsertPrefs(patch: Partial<DailyLoopPrefs>): Promise<DailyLoopPrefs>;
  stampBriefViewed(): Promise<void>;
  listConnections(): Promise<ExternalConnectionRow[]>;
  upsertConnection(provider: string, status: string): Promise<ExternalConnectionRow>;
  getIdempotent<T>(toolName: string, clientId?: string): Promise<T | null>;
  saveIdempotent(toolName: string, clientId: string | undefined, value: unknown): Promise<void>;
  uploadExportFile(path: string, bytes: Uint8Array, contentType: string, expiresInSeconds: number): Promise<string>;
  recordAuditEvent(event: {
    event_type: string;
    source?: string;
    actor?: AuditActor;
    client_name?: string | null;
    tool_name?: string | null;
    entity_type?: string | null;
    entity_id?: string | null;
    detail?: Record<string, unknown>;
  }): Promise<void>;
  listAuditEvents(limit?: number): Promise<AuditEventRecord[]>;
  ensureLoginEventLogged(clientName?: string | null): Promise<{ firstConnect: boolean }>;
  exportAllUserData(): Promise<ExportBundleInput>;
  deleteAccount(): Promise<{ deleted: boolean; storage_objects_deleted?: number; phone_note: string }>;
}

export const DEFAULT_PROFILE = (userId: string, email: string | null, displayName: string | null = null): RiderProfile => ({
  user_id: userId,
  email,
  ...(displayName ? { display_name: displayName } : {}),
  timezone: 'America/Los_Angeles',
  unit_system: 'imperial',
  segment: 'enthusiast',
  philosophy: 'polarized',
  involvement: 'week_by_week',
  weekly_hours_target: 6,
  age_range: null,
  sex: null,
  availability: {},
  gear: {},
  ride_type: null,
  ride_type_source: null,
  ride_type_inferred_from: {},
  ride_mix_prefs: {},
  my_clubs: [],
  verified_email_aliases: [],
  setup_version: null,
  whats_new_seen_version: null,
  field_provenance: {},
});

export const DEFAULT_PREFS = (userId: string): DailyLoopPrefs => ({
  user_id: userId,
  brief_time_local: '07:00',
  email_fallback_enabled: true,
  fallback_delay_min: 120,
  weekly_email_enabled: true,
  weekly_digest_enabled: true,
  pre_ride_email_enabled: true,
  morning_brief_routine_enabled: true,
  evening_ride_check_routine_enabled: true,
  weekend_preview_routine_enabled: true,
  paused_until: null,
  unanswered_nudges: 0,
  last_brief_viewed_at: null,
});


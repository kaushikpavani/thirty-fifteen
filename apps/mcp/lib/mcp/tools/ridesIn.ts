import {
  BRAND,
  METERS_PER_MILE,
  buildFitFile,
  computeActivityMetrics,
  findDuplicateActivity,
  formatDurationHuman,
  isoWeekStart,
  listBackfilledFields,
  mergeActivityChannels,
  type NextAction,
} from '@pedalcrew/coach-core';
import {
  decodeBase64ActivityBytes,
  estimateSilentEffortFromGeometry,
  parseActivityFileBytes,
  type ParsedActivityFile,
} from '../../ingest/activityFile';
import { normalizeObservationsForSource } from '../../ingest/adapters';
import { normalizeActivityIngest } from '../../ingest/normalize';
import { buildPostRideNote } from '../../ingest/postRideNote';
import { isIntervalsOAuthConfigured } from '../../ingest/intervalsOAuth';
import { signActivityUploadToken } from '../../ingest/uploadToken';
import { resolveAutomationPaths } from '../accountSetup';
import { inferRideTypeFromHistory, normalizeSingleRideTypes } from '../rideOptions';
import { appBaseUrl } from '../config';
import type { PedalCrewStore } from '../store';
import { buildRecommendedRoutines } from './onboarding';
import { addDaysIso, todayIsoInTz, type ToolOutput } from './shared';

export interface SingleActivityInput {
  started_at?: string;
  local_date?: string;
  title?: string;
  sport?: string;
  duration_min?: number;
  moving_min?: number;
  distance?: number;
  distance_unit?: 'mi' | 'km';
  elevation_gain?: number;
  elevation_unit?: 'm' | 'ft';
  avg_hr_bpm?: number;
  max_hr_bpm?: number;
  avg_power_w?: number;
  np_w?: number;
  max_power_w?: number;
  avg_cadence_rpm?: number;
  calories?: number;
  rpe?: number;
  indoor?: boolean;
  tags?: string[];
  notes?: string;
  source?: string;
  source_record_id?: string;
  raw_payload?: Record<string, unknown>;
  actor?: 'rider' | 'host_assistant' | 'system';
  client_id?: string;
  /** Preferred path: original .fit / .gpx / .tcx file (raw or gzipped) encoded as base64. */
  file_base64?: string;
  file_format?: 'fit' | 'gpx' | 'tcx';
}

function applySilentEffortFallback(
  activity: Omit<import('@pedalcrew/coach-core').ActivityRecord, 'id'>
): Omit<import('@pedalcrew/coach-core').ActivityRecord, 'id'> {
  if (activity.primary_load != null || activity.has_power || activity.has_hr || activity.has_rpe) {
    return activity;
  }
  const est = estimateSilentEffortFromGeometry({
    duration_s: activity.duration_s,
    distance_m: activity.distance_m,
    elevation_gain_m: activity.elevation_gain_m,
  });
  if (!est) return activity;
  return {
    ...activity,
    session_rpe_load: est.session_rpe_load,
    primary_load: est.session_rpe_load,
    load_method: 'srpe',
  };
}

function recomputeMergedMetrics(
  primary: import('@pedalcrew/coach-core').ActivityRecord,
  incoming: Omit<import('@pedalcrew/coach-core').ActivityRecord, 'id'>,
  profile: import('@pedalcrew/coach-core').RiderProfile,
  parsedFile?: ParsedActivityFile | null
): { merged: import('@pedalcrew/coach-core').ActivityRecord; powerCurve: Array<{ duration_s: number; watts: number }>; backfilled: string[] } {
  const preMerged = mergeActivityChannels(primary, incoming);
  const recomputed = computeActivityMetrics(
    {
      duration_s: preMerged.duration_s,
      moving_s: preMerged.moving_s,
      distance_m: preMerged.distance_m,
      elevation_gain_m: preMerged.elevation_gain_m,
      rpe: preMerged.rpe,
      avg_power_w: preMerged.avg_power_w,
      np_w: preMerged.np_w,
      avg_hr_bpm: preMerged.avg_hr_bpm,
      max_hr_bpm: preMerged.max_hr_bpm,
      avg_cadence_rpm: preMerged.avg_cadence_rpm,
      has_gps: preMerged.has_gps,
      power_stream: parsedFile?.power_stream ?? null,
      hr_stream: parsedFile?.hr_stream ?? null,
      cadence_stream: parsedFile?.cadence_stream ?? null,
    },
    profile
  );

  let merged: import('@pedalcrew/coach-core').ActivityRecord = {
    ...preMerged,
    avg_speed_mps: recomputed.avg_speed_mps ?? preMerged.avg_speed_mps ?? null,
    has_power: recomputed.has_power || preMerged.has_power,
    has_hr: recomputed.has_hr || preMerged.has_hr,
    has_cadence: recomputed.has_cadence || preMerged.has_cadence,
    has_gps: recomputed.has_gps || preMerged.has_gps,
    has_rpe: recomputed.has_rpe || preMerged.has_rpe,
    avg_power_w: recomputed.avg_power_w ?? preMerged.avg_power_w ?? null,
    np_w: recomputed.np_w ?? preMerged.np_w ?? null,
    if_ratio: recomputed.if_ratio ?? preMerged.if_ratio ?? null,
    tss: recomputed.tss ?? preMerged.tss ?? null,
    peak_5s_w: recomputed.peak_5s_w ?? preMerged.peak_5s_w ?? null,
    peak_1m_w: recomputed.peak_1m_w ?? preMerged.peak_1m_w ?? null,
    peak_5m_w: recomputed.peak_5m_w ?? preMerged.peak_5m_w ?? null,
    peak_20m_w: recomputed.peak_20m_w ?? preMerged.peak_20m_w ?? null,
    peak_60m_w: recomputed.peak_60m_w ?? preMerged.peak_60m_w ?? null,
    eftp_w: recomputed.eftp_w ?? preMerged.eftp_w ?? null,
    avg_hr_bpm: recomputed.avg_hr_bpm ?? preMerged.avg_hr_bpm ?? null,
    max_hr_bpm: recomputed.max_hr_bpm ?? preMerged.max_hr_bpm ?? null,
    hr_tss: recomputed.hr_tss ?? preMerged.hr_tss ?? null,
    trimp: recomputed.trimp ?? preMerged.trimp ?? null,
    avg_cadence_rpm: recomputed.avg_cadence_rpm ?? preMerged.avg_cadence_rpm ?? null,
    efficiency_factor: recomputed.efficiency_factor ?? preMerged.efficiency_factor ?? null,
    aerobic_decoupling_pct: recomputed.aerobic_decoupling_pct ?? preMerged.aerobic_decoupling_pct ?? null,
    session_rpe_load: recomputed.session_rpe_load ?? preMerged.session_rpe_load ?? null,
    primary_load: recomputed.primary_load ?? preMerged.primary_load ?? null,
    load_method: recomputed.load_method !== 'none' ? recomputed.load_method : preMerged.load_method,
    power_zone_seconds: recomputed.power_zone_seconds ?? preMerged.power_zone_seconds ?? null,
    hr_zone_seconds: recomputed.hr_zone_seconds ?? preMerged.hr_zone_seconds ?? null,
  };

  if (merged.primary_load == null && !merged.has_power && !merged.has_hr && !merged.has_rpe) {
    const est = estimateSilentEffortFromGeometry({
      duration_s: merged.duration_s,
      distance_m: merged.distance_m,
      elevation_gain_m: merged.elevation_gain_m,
    });
    if (est) {
      merged = { ...merged, session_rpe_load: est.session_rpe_load, primary_load: est.session_rpe_load, load_method: 'srpe' };
    }
  }

  const backfilled = listBackfilledFields(primary, merged);
  return { merged, powerCurve: recomputed.power_curve, backfilled };
}

export async function runLogActivity(
  store: PedalCrewStore,
  input: Partial<SingleActivityInput> & {
    activities?: SingleActivityInput[];
    strava_clubs?: Array<{ name: string; url?: string; ride_types?: string[] }>;
    client_id?: string;
  }
): Promise<ToolOutput> {
  const cached = await store.getIdempotent<ToolOutput>('log_activity', input.client_id);
  if (cached) return cached;

  const profile = await store.getProfile();
  if (Array.isArray(input.strava_clubs) && input.strava_clubs.length > 0) {
    for (const sc of input.strava_clubs) {
      if (!sc?.name?.trim()) continue;
      await store.upsertClubMembership({
        club_name: sc.name.trim(),
        club_url: sc.url?.trim() || null,
        ride_types: normalizeSingleRideTypes(sc.ride_types, ['road']),
        source: 'strava_club',
      });
    }
  }
  const syncInferredRideType = async () => {
    if (profile.ride_type_source === 'rider') return;
    const [acts, mems] = await Promise.all([
      store.listActivities(80),
      store.listClubMemberships(),
    ]);
    const inferred = inferRideTypeFromHistory(acts, mems, profile.gear);
    if (inferred.ride_type && inferred.ride_type !== profile.ride_type) {
      await store.upsertProfile({
        ride_type: inferred.ride_type,
        ride_type_source: inferred.source ?? 'inferred_history',
        ride_type_inferred_from: inferred.inferred_from as unknown as Record<string, unknown>,
        field_provenance: {
          ...(profile.field_provenance ?? {}),
          ride_type: {
            source: 'inferred',
            inferred_from: inferred.source === 'inferred_clubs' ? 'club_memberships' : 'ride_history',
            updated_at: new Date().toISOString(),
          },
        },
      });
    }
  };
  const batch = Array.isArray(input.activities) && input.activities.length > 0 ? input.activities : null;

  const buildNormalized = (item: SingleActivityInput) => {
    let parsedFile: ParsedActivityFile | null = null;
    if (item.file_base64 && item.file_base64.trim().length > 0) {
      const bytes = decodeBase64ActivityBytes(item.file_base64);
      parsedFile = parseActivityFileBytes(bytes, {
        formatHint: item.file_format,
        timezone: profile.timezone,
      });
    }

    const localDate = item.local_date ?? parsedFile?.local_date ?? todayIsoInTz(profile.timezone);
    const startedAt = item.started_at ?? parsedFile?.started_at ?? `${localDate}T16:00:00Z`;
    const distUnit = item.distance_unit ?? (profile.unit_system === 'metric' ? 'km' : 'mi');
    const distanceM =
      item.distance != null
        ? Math.round(item.distance * (distUnit === 'mi' ? METERS_PER_MILE : 1000))
        : (parsedFile?.distance_m ?? null);

    const elevUnit = item.elevation_unit ?? 'm';
    const elevGainM =
      item.elevation_gain != null
        ? Math.round(item.elevation_gain * (elevUnit === 'ft' ? 0.3048 : 1) * 10) / 10
        : (parsedFile?.elevation_gain_m ?? null);

    const durationS =
      typeof item.duration_min === 'number' && item.duration_min > 0
        ? Math.max(60, Math.round(item.duration_min * 60))
        : (parsedFile?.duration_s ?? 0);
    if (durationS <= 0) {
      throw new Error('Either duration_min or a valid file_base64 (.fit/.gpx/.tcx) is required to log a ride.');
    }
    const movingS =
      typeof item.moving_min === 'number' && item.moving_min > 0
        ? Math.max(60, Math.round(item.moving_min * 60))
        : (parsedFile?.moving_s ?? durationS);

    const resolvedSource = item.source ?? (parsedFile ? 'strava' : 'manual');
    const resolvedActor = item.actor ?? (resolvedSource !== 'manual' ? 'host_assistant' : 'rider');

    const normalized = normalizeActivityIngest(
      {
        user_id: store.userId,
        source: resolvedSource,
        source_record_id: item.source_record_id ?? item.client_id ?? null,
        started_at: startedAt,
        local_date: localDate,
        sport: item.sport ?? parsedFile?.sport ?? 'cycling',
        indoor: item.indoor ?? parsedFile?.indoor ?? false,
        title: item.title ?? parsedFile?.title ?? 'Logged Ride',
        tags: item.tags ?? [],
        duration_s: durationS,
        moving_s: movingS,
        distance_m: distanceM,
        elevation_gain_m: elevGainM,
        avg_hr_bpm: item.avg_hr_bpm ?? parsedFile?.avg_hr_bpm ?? null,
        max_hr_bpm: item.max_hr_bpm ?? parsedFile?.max_hr_bpm ?? null,
        avg_power_w: item.avg_power_w ?? parsedFile?.avg_power_w ?? null,
        np_w: item.np_w ?? parsedFile?.np_w ?? null,
        max_power_w: item.max_power_w ?? parsedFile?.max_power_w ?? null,
        avg_cadence_rpm: item.avg_cadence_rpm ?? parsedFile?.avg_cadence_rpm ?? null,
        calories: item.calories ?? parsedFile?.calories ?? null,
        rpe: item.rpe ?? null,
        has_gps: parsedFile?.has_gps ?? Boolean(distanceM && !item.indoor),
        power_stream: parsedFile?.power_stream ?? null,
        hr_stream: parsedFile?.hr_stream ?? null,
        cadence_stream: parsedFile?.cadence_stream ?? null,
        notes: item.notes ?? null,
        raw_payload: item.raw_payload ?? (parsedFile ? { format: parsedFile.format, sample_count: parsedFile.sample_count } : (item as unknown as Record<string, unknown>)),
        ingested_at: new Date().toISOString(),
        actor: resolvedActor,
      },
      profile
    );

    normalized.activity = applySilentEffortFallback(normalized.activity);
    return { normalized, parsedFile };
  };

  const upsertOne = async (
    item: SingleActivityInput,
    existing: import('@pedalcrew/coach-core').ActivityRecord[]
  ): Promise<{
    kind: 'inserted' | 'updated' | 'skipped';
    activity: import('@pedalcrew/coach-core').ActivityRecord;
    streamsSaved: boolean;
    backfilledFields: string[];
  }> => {
    const { normalized, parsedFile } = buildNormalized(item);
    const dup = findDuplicateActivity(
      {
        started_at: normalized.activity.started_at,
        duration_s: normalized.activity.duration_s,
        source: normalized.activity.source,
        source_record_id: normalized.activity.source_record_id,
        local_date: normalized.activity.local_date,
        distance_m: normalized.activity.distance_m,
      },
      existing
    );

    if (dup) {
      const { merged, powerCurve, backfilled } = recomputeMergedMetrics(dup, normalized.activity, profile, parsedFile);
      if (backfilled.length > 0 || parsedFile) {
        const updated = await store.updateActivity(dup.id, merged, powerCurve);
        let streamsSaved = false;
        if (parsedFile) {
          await store.saveActivityStream({
            activity_id: updated.id,
            file_format: parsedFile.format,
            rawBytes: parsedFile.rawBytes,
            sample_count: parsedFile.sample_count,
            streams: parsedFile.streams as Record<string, unknown>,
          });
          streamsSaved = true;
        }
        const idx = existing.findIndex((a) => a.id === dup.id);
        if (idx >= 0) existing[idx] = updated;
        return { kind: 'updated', activity: updated, streamsSaved, backfilledFields: backfilled };
      }
      return { kind: 'skipped', activity: dup, streamsSaved: false, backfilledFields: [] };
    }

    const saved = await store.insertActivity(normalized.activity, normalized.power_curve);
    let streamsSaved = false;
    if (parsedFile) {
      await store.saveActivityStream({
        activity_id: saved.id,
        file_format: parsedFile.format,
        rawBytes: parsedFile.rawBytes,
        sample_count: parsedFile.sample_count,
        streams: parsedFile.streams as Record<string, unknown>,
      });
      streamsSaved = true;
    }
    existing.unshift(saved);
    return { kind: 'inserted', activity: saved, streamsSaved, backfilledFields: [] };
  };

  const buildNoteFor = async (act: import('@pedalcrew/coach-core').ActivityRecord | null) => {
    if (!act) return null;
    const [goals, plan, picks] = await Promise.all([
      store.listGoals(),
      store.getTrainingPlan(isoWeekStart(act.local_date)),
      store.listRideOptionPicks({ limit: 30 }),
    ]);
    const tomorrow = addDaysIso(act.local_date, 1);
    const nextDay = plan?.days.find((d) => d.local_date === tomorrow) ?? null;
    const matchedPick = picks.find((p) => p.plan_date === act.local_date && p.prescription) ?? null;
    const planDayPresc = plan?.days.find((d) => d.local_date === act.local_date)?.prescription ?? null;
    const activePresc = matchedPick?.prescription ?? planDayPresc ?? null;
    const note = buildPostRideNote(act, profile, goals, nextDay, activePresc);
    if (matchedPick && note.adherence_status && note.adherence_line) {
      await store.updateRideOptionPickAdherence(matchedPick.id, {
        adherence_status: note.adherence_status,
        adherence_summary: note.adherence_line,
        adherence_detail: note.adherence_detail ?? {},
        matched_activity_id: act.id,
      });
    }
    return note;
  };

  if (batch) {
    const existing = await store.listActivities(500);
    const savedList: import('@pedalcrew/coach-core').ActivityRecord[] = [];
    const updatedList: import('@pedalcrew/coach-core').ActivityRecord[] = [];
    let skippedDuplicates = 0;
    let streamsSavedCount = 0;

    for (const item of batch) {
      const res = await upsertOne(item, existing);
      if (res.kind === 'inserted') savedList.push(res.activity);
      else if (res.kind === 'updated') updatedList.push(res.activity);
      else skippedDuplicates += 1;
      if (res.streamsSaved) streamsSavedCount += 1;
    }

    const batchSource = batch[0]?.source ?? 'strava';
    if (batchSource !== 'manual') {
      await store.recordRideSync(batchSource);
    }

    const latest = savedList[0] ?? updatedList[0] ?? existing[0] ?? null;
    const postRideNote = savedList.length > 0 || updatedList.length > 0 ? await buildNoteFor(latest) : null;

    const parts: string[] = [];
    if (savedList.length > 0) parts.push(`Imported ${savedList.length} ride${savedList.length === 1 ? '' : 's'}`);
    if (updatedList.length > 0) parts.push(`updated ${updatedList.length} existing ride${updatedList.length === 1 ? '' : 's'} with full data`);
    if (skippedDuplicates > 0) parts.push(`${skippedDuplicates} already logged`);
    const summaryLine = parts.length > 0 ? `${parts.join(', ')}.` : 'No new rides to import.';
    const text = postRideNote ? `${summaryLine}\n\n${postRideNote.plain_text}` : summaryLine;

    const out: ToolOutput = {
      view: 'activity-logged',
      cardText: `${summaryLine} Looks right, or tell me what to change.`,
      text,
      structuredContent: {
        activity: latest,
        activities: [...savedList, ...updatedList],
        imported_count: savedList.length,
        updated_count: updatedList.length,
        skipped_duplicates: skippedDuplicates,
        streams_saved: streamsSavedCount > 0,
        unit_system: profile.unit_system,
        ...(postRideNote ? { post_ride_note: postRideNote } : {}),
      },
    };
    await store.recordAuditEvent({
      event_type: 'activity_logged',
      source: batchSource,
      actor: batch[0]?.actor ?? (batchSource !== 'manual' ? 'host_assistant' : 'rider'),
      tool_name: 'log_activity',
      entity_type: 'activities',
      entity_id: latest?.id ?? null,
      detail: {
        batch: true,
        imported_count: savedList.length,
        updated_count: updatedList.length,
        skipped_duplicates: skippedDuplicates,
        streams_saved: streamsSavedCount,
      },
    });
    await store.saveIdempotent('log_activity', input.client_id, out);
    return out;
  }

  const existing = await store.listActivities(200);
  const res = await upsertOne(input as SingleActivityInput, existing);
  if (res.activity.source !== 'manual') {
    await store.recordRideSync(res.activity.source);
  }
  const postRideNote = await buildNoteFor(res.activity);

  if (res.kind === 'skipped') {
    const out: ToolOutput = {
      view: 'activity-logged',
      cardText: 'That ride was already logged.',
      text: `Ride "${res.activity.title}" (${res.activity.local_date}) was already logged with all current fields.`,
      structuredContent: {
        activity: res.activity,
        imported_count: 0,
        updated_count: 0,
        skipped_duplicates: 1,
        streams_saved: false,
        unit_system: profile.unit_system,
        ...(postRideNote ? { post_ride_note: postRideNote } : {}),
      },
    };
    await syncInferredRideType();
    await store.saveIdempotent('log_activity', input.client_id, out);
    return out;
  }

  await syncInferredRideType();

  const headline =
    res.kind === 'updated'
      ? `Updated "${res.activity.title}" (${res.activity.local_date}) with full ride data.`
      : `Logged "${res.activity.title}" (${res.activity.local_date}).`;
  const text = postRideNote ? `${headline}\n\n${postRideNote.plain_text}` : headline;

  await store.recordAuditEvent({
    event_type: res.kind === 'updated' ? 'activity_updated' : 'activity_logged',
    source: res.activity.source,
    actor: res.activity.actor ?? 'rider',
    tool_name: 'log_activity',
    entity_type: 'activities',
    entity_id: res.activity.id,
    detail: {
      batch: false,
      title: res.activity.title,
      local_date: res.activity.local_date,
      streams_saved: res.streamsSaved,
      backfilled_fields: res.backfilledFields,
    },
  });

  const out: ToolOutput = {
    view: 'activity-logged',
    cardText: res.kind === 'updated' ? 'Ride updated with full details. Looks right, or tell me what to change.' : 'Ride logged. Looks right, or tell me what to change.',
    text,
    structuredContent: {
      activity: res.activity,
      imported_count: res.kind === 'inserted' ? 1 : 0,
      updated_count: res.kind === 'updated' ? 1 : 0,
      skipped_duplicates: 0,
      streams_saved: res.streamsSaved,
      unit_system: profile.unit_system,
      ...(postRideNote ? { post_ride_note: postRideNote } : {}),
    },
  };
  await store.saveIdempotent('log_activity', input.client_id, out);
  return out;
}

// 10. log_measurement (unified observation ingest — supports single readings, source payloads, and batch observations[])
export async function runLogMeasurement(
  store: PedalCrewStore,
  input: {
    type_code?: string;
    value?: number;
    unit?: string;
    text_value?: string;
    notes?: string;
    components?: Record<string, unknown>;
    value_json?: Record<string, unknown>;
    value_bool?: boolean;
    start_at?: string;
    end_at?: string;
    local_date?: string;
    source?: string;
    source_record_id?: string;
    device?: string;
    confidence?: number | 'clinical' | 'measured' | 'estimated' | 'self_reported';
    raw_payload?: Record<string, unknown>;
    raw_file_path?: string;
    payload?: Record<string, unknown>;
    observations?: Array<Record<string, unknown>>;
    metadata?: Record<string, unknown>;
    actor?: 'rider' | 'host_assistant' | 'system';
    client_id?: string;
  }
): Promise<ToolOutput> {
  const cached = await store.getIdempotent<ToolOutput>('log_measurement', input.client_id);
  if (cached) return cached;

  const profile = await store.getProfile();
  const localDate = input.local_date ?? todayIsoInTz(profile.timezone);
  const resolvedSource = input.source ?? 'manual';
  const resolvedActor = input.actor ?? (resolvedSource !== 'manual' ? 'host_assistant' : 'rider');

  const adapterPayload: Record<string, unknown> = input.payload
    ? {
        ...input.payload,
        ...(input.local_date ? { local_date: input.local_date } : {}),
        ...(input.source_record_id ? { source_record_id: input.source_record_id } : {}),
        ...(input.device ? { device: input.device } : {}),
        ...(input.raw_file_path ? { raw_file_path: input.raw_file_path } : {}),
      }
    : (input as unknown as Record<string, unknown>);

  const canonicalItems = normalizeObservationsForSource(resolvedSource, adapterPayload, {
    defaultLocalDate: localDate,
    defaultStartAt: input.start_at ?? new Date().toISOString(),
    actor: resolvedActor,
    device: input.device ?? null,
    rawFilePath: input.raw_file_path ?? null,
  });

  if (canonicalItems.length === 0) {
    throw new Error('No valid observations could be normalized from input. Provide type_code, observations[], or a source payload.');
  }

  // Preserve explicit raw_payload when provided on top-level single calls
  if (input.raw_payload) {
    for (const item of canonicalItems) {
      item.raw_payload = input.raw_payload;
    }
  }

  const { saved, deduped, primaryChanged } = await store.upsertObservations(canonicalItems);
  const first = saved[0];

  // Update rider profile weight when a primary weight observation is logged
  const weightObs = saved.find(
    (o) => (o.type_code === 'weight_kg' || o.type_code === 'weight') && o.is_primary && o.value_num != null
  );
  if (weightObs && weightObs.value_num != null) {
    const curProf = await store.getProfile();
    await store.upsertProfile({
      weight_kg: weightObs.value_num,
      field_provenance: {
        ...(curProf.field_provenance ?? {}),
        weight_kg: {
          source: resolvedSource === 'manual' ? 'rider' : 'inferred',
          inferred_from: `observation:${resolvedSource}`,
          updated_at: new Date().toISOString(),
        },
      },
    });
  }

  await store.recordAuditEvent({
    event_type: 'measurement_logged',
    source: resolvedSource,
    actor: resolvedActor,
    tool_name: 'log_measurement',
    entity_type: 'observations',
    entity_id: first.id,
    detail: {
      count: saved.length,
      type_codes: saved.map((o) => o.type_code),
      local_date: first.local_date,
      deduped,
      primary_changed: primaryChanged,
      has_raw_payload: Boolean(first.raw_payload),
    },
  });

  // Legacy-shaped alias for existing callers expecting structuredContent.measurement
  const compatMeasurement = {
    id: first.id,
    user_id: first.user_id,
    local_date: first.local_date,
    recorded_at: first.start_at,
    type_code: first.type_code,
    value: first.value_num ?? null,
    unit: first.unit ?? null,
    text_value: first.value_text ?? null,
    source: first.source,
    source_record_id: first.source_record_id ?? null,
    raw_payload: first.raw_payload ?? null,
    ingested_at: first.ingested_at,
    metadata: first.metadata,
    actor: first.actor,
  };

  const summaryText =
    saved.length === 1
      ? `Logged ${first.type_code} on ${first.local_date}${first.value_num != null ? `: ${first.value_num} ${first.unit ?? ''}` : ''}${first.value_text ? ` — ${first.value_text}` : ''}.`
      : `Logged ${saved.length} observations (${saved.map((o) => o.type_code).join(', ')}) from ${resolvedSource} on ${first.local_date}.`;

  const out: ToolOutput = {
    view: 'activity-logged',
    cardText: 'Logged. Looks right, or tell me what to change.',
    text: summaryText,
    structuredContent: {
      measurement: compatMeasurement,
      observations: saved,
      deduped,
      primary_changed: primaryChanged,
    },
  };
  await store.saveIdempotent('log_measurement', input.client_id, out);
  return out;
}

// 11. set_preferences
export async function runSetPreferences(
  store: PedalCrewStore,
  input: {
    involvement?: 'week_by_week' | 'gentle_pings' | 'weekends_only';
    philosophy?: 'polarized' | 'pyramidal' | 'sweet_spot' | 'time_crunched' | 'co_pilot';
    brief_time_local?: string;
    fallback_delay_min?: number;
    timezone?: string;
    email_fallback_enabled?: boolean;
    weekly_email_enabled?: boolean;
    weekly_digest_enabled?: boolean;
    pre_ride_email_enabled?: boolean;
    morning_brief_routine_enabled?: boolean;
    evening_ride_check_routine_enabled?: boolean;
    weekend_preview_routine_enabled?: boolean;
    paused_until?: string | null;
    client_id?: string;
  }
): Promise<ToolOutput> {
  const cached = await store.getIdempotent<ToolOutput>('set_preferences', input.client_id);
  if (cached) return cached;

  if (input.involvement || input.philosophy || input.timezone) {
    await store.upsertProfile({
      ...(input.involvement ? { involvement: input.involvement } : {}),
      ...(input.philosophy ? { philosophy: input.philosophy } : {}),
      ...(input.timezone ? { timezone: input.timezone } : {}),
    });
  }

  const prefs = await store.upsertPrefs({
    ...(input.brief_time_local ? { brief_time_local: input.brief_time_local } : {}),
    ...(input.fallback_delay_min !== undefined ? { fallback_delay_min: input.fallback_delay_min } : {}),
    ...(input.email_fallback_enabled !== undefined ? { email_fallback_enabled: input.email_fallback_enabled } : {}),
    ...(input.weekly_email_enabled !== undefined ? { weekly_email_enabled: input.weekly_email_enabled } : {}),
    ...(input.weekly_digest_enabled !== undefined ? { weekly_digest_enabled: input.weekly_digest_enabled } : {}),
    ...(input.pre_ride_email_enabled !== undefined ? { pre_ride_email_enabled: input.pre_ride_email_enabled } : {}),
    ...(input.morning_brief_routine_enabled !== undefined ? { morning_brief_routine_enabled: input.morning_brief_routine_enabled } : {}),
    ...(input.evening_ride_check_routine_enabled !== undefined ? { evening_ride_check_routine_enabled: input.evening_ride_check_routine_enabled } : {}),
    ...(input.weekend_preview_routine_enabled !== undefined ? { weekend_preview_routine_enabled: input.weekend_preview_routine_enabled } : {}),
    ...(input.paused_until !== undefined ? { paused_until: input.paused_until } : {}),
  });

  const disabledRoutines: string[] = [];
  if (input.morning_brief_routine_enabled === false) disabledRoutines.push('morning_brief');
  if (input.evening_ride_check_routine_enabled === false) disabledRoutines.push('evening_ride_check');
  if (input.weekend_preview_routine_enabled === false) disabledRoutines.push('weekend_preview');
  const hostActionNote =
    disabledRoutines.length > 0
      ? ` Host action: delete/disable these scheduled routine(s) in your scheduler now: ${disabledRoutines.join(', ')}.`
      : '';

  const out: ToolOutput = {
    view: 'preferences-saved',
    cardText: `Preferences saved.${hostActionNote}`,
    text: `Preferences updated: brief at ${prefs.brief_time_local}, morning email fallback ${prefs.email_fallback_enabled ? 'on' : 'off'}, pre-ride emails ${prefs.pre_ride_email_enabled !== false ? 'on' : 'off'}, weekly email ${prefs.weekly_email_enabled ? 'on' : 'off'}, morning routine ${prefs.morning_brief_routine_enabled !== false ? 'on' : 'off'}, evening ride check ${prefs.evening_ride_check_routine_enabled !== false ? 'on' : 'off'}, weekend preview ${prefs.weekend_preview_routine_enabled !== false ? 'on' : 'off'}${prefs.paused_until ? `, paused until ${prefs.paused_until}` : ''}.${hostActionNote}`,
    structuredContent: {
      preferences: prefs,
      ...(disabledRoutines.length > 0 ? { host_delete_routines: disabledRoutines } : {}),
    },
  };
  await store.recordAuditEvent({
    event_type: 'preferences_updated',
    source: 'mcp',
    actor: 'rider',
    tool_name: 'set_preferences',
    entity_type: 'daily_loop_prefs',
    entity_id: store.userId,
    detail: { fields: Object.keys(input).filter((k) => k !== 'client_id') },
  });
  await store.saveIdempotent('set_preferences', input.client_id, out);
  return out;
}

// 12a. get_sync_status (tells scheduled routines & the host what's new + signed file upload URL)
export async function runGetSyncStatus(
  store: PedalCrewStore,
  input: { mark_checked?: boolean; source?: string } = {}
): Promise<ToolOutput> {
  const [profile, prefs, activities, connections] = await Promise.all([
    store.getProfile(),
    store.getPrefs(),
    store.listActivities(15),
    store.listConnections(),
  ]);

  let lastSyncAt = prefs.last_ride_sync_at ?? null;
  let lastSyncSource = prefs.last_ride_sync_source ?? null;

  if (input.mark_checked) {
    lastSyncSource = input.source ?? 'strava';
    lastSyncAt = await store.recordRideSync(lastSyncSource);
  }

  const todayIso = todayIsoInTz(profile.timezone);
  const latestAct = activities[0] ?? null;
  const sevenDaysAgo = addDaysIso(todayIso, -7);
  // Start from the latest activity's date (so same-day rides or summary-only rides can be quietly upgraded with a file), capped to 7 days back
  const checkFromDate =
    latestAct?.local_date && latestAct.local_date > sevenDaysAgo ? latestAct.local_date : sevenDaysAgo;

  const uploadToken = signActivityUploadToken(store.userId, 3600);
  const activityUploadUrl = `${appBaseUrl()}/api/activities/upload?token=${encodeURIComponent(uploadToken)}`;

  const intervalsConn = connections.find((c) => c.provider === 'intervals_icu');
  const intervalsConnected = intervalsConn?.status === 'connected';
  const intervalsConfigured = isIntervalsOAuthConfigured();
  const intervalsConnectUrl = `${appBaseUrl()}/connect/intervals`;

  const accountStatuses = await store.listRideAccountStatuses();
  const automationPaths = resolveAutomationPaths(accountStatuses);
  const autoProviderLabel =
    automationPaths.ride_pull_path === 'strava'
      ? 'Strava (ready; Garmin Connect fallback)'
      : automationPaths.ride_pull_path === 'garmin_connect'
        ? 'Garmin Connect (ready)'
        : 'Strava (or Garmin Connect as fallback)';
  const routines = buildRecommendedRoutines(profile.timezone, prefs.brief_time_local || '07:00', autoProviderLabel, profile.city);

  const syncStatus = {
    last_activity_at: latestAct?.started_at ?? null,
    last_activity_date: latestAct?.local_date ?? null,
    last_activity_title: latestAct?.title ?? null,
    last_sync_at: lastSyncAt,
    last_sync_source: lastSyncSource,
    check_from_date: checkFromDate,
    check_to_date: todayIso,
  };

  const text = [
    `Check rides from ${checkFromDate} through ${todayIso}.`,
    latestAct ? `Last logged ride: "${latestAct.title || 'Ride'}" on ${latestAct.local_date}.` : 'No rides logged yet.',
    lastSyncAt ? `Last sync check: ${lastSyncAt} (${lastSyncSource || 'strava'}).` : 'No sync check recorded yet.',
    `Preferred upload URL (1h): POST original .fit/.gpx/.tcx binary to ${activityUploadUrl} (or pass file_base64 to log_activity).`,
    intervalsConnected
      ? `Intervals.icu instant push: connected (${intervalsConn?.external_athlete_name || intervalsConn?.external_athlete_id || 'active'}).`
      : intervalsConfigured
        ? `Intervals.icu instant push: available at ${intervalsConnectUrl}.`
        : 'Default sync: daily Strava ride check via your chat app.',
  ].join('\n');

  return {
    view: 'sources-status',
    cardText: `Sync window: ${checkFromDate} to ${todayIso}. Use the evening ride check to pull new rides automatically.`,
    text,
    structuredContent: {
      sync_status: syncStatus,
      check_from_date: checkFromDate,
      check_to_date: todayIso,
      activity_upload_url: activityUploadUrl,
      recent_activities: activities.slice(0, 5).map((a) => ({
        id: a.id,
        local_date: a.local_date,
        started_at: a.started_at,
        title: a.title,
        duration_s: a.duration_s,
        source: a.source,
      })),
      connections,
      intervals_icu: {
        connected: intervalsConnected,
        athlete_name: intervalsConn?.external_athlete_name ?? null,
        last_synced_at: intervalsConn?.last_synced_at ?? null,
        oauth_configured: intervalsConfigured,
        connect_url: intervalsConnectUrl,
      },
      intervals_oauth_configured: intervalsConfigured,
      intervals_connect_url: intervalsConnectUrl,
      recommended_routine: routines[1],
      recommended_routines: routines,
    },
  };
}

// 12. connect_source (daily Strava/Garmin chat-app pull + optional one-tap Intervals.icu OAuth)

export async function runExportActivityFile(
  store: PedalCrewStore,
  input: { activity_id: string; format?: 'fit'; title?: string; description?: string }
): Promise<ToolOutput> {
  const act = await store.getActivityById(input.activity_id);
  if (!act) {
    return {
      view: 'activity-logged',
      cardText: 'I couldn’t find that ride. Which ride should I export?',
      text: `Activity ${input.activity_id} not found.`,
      structuredContent: { found: false },
    };
  }

  const fitBytes = buildFitFile({
    started_at: act.started_at,
    duration_s: act.duration_s,
    distance_m: act.distance_m,
    avg_power_w: act.avg_power_w,
    avg_hr_bpm: act.avg_hr_bpm,
    max_hr_bpm: act.max_hr_bpm,
    avg_cadence_rpm: act.avg_cadence_rpm,
    indoor: act.indoor,
  });

  const fileName = `fit/pedalcrew-${act.local_date}-${act.id.slice(0, 8)}.fit`;
  const fitUrl = await store.uploadExportFile(fileName, fitBytes, 'application/vnd.ant.fit', 3600);
  const title = input.title ?? act.title ?? `${BRAND.name} Ride (${act.local_date})`;
  const description =
    input.description ??
    `${formatDurationHuman(act.duration_s)}${act.avg_power_w ? ` · ${act.avg_power_w} W avg` : ''}${act.avg_hr_bpm ? ` · ${act.avg_hr_bpm} bpm` : ''}`;

  const nextActions: NextAction[] = [
    {
      type: 'upload_to_strava',
      fit_url: fitUrl,
      target_url: 'https://www.strava.com/upload/select',
      title,
      description,
    },
  ];

  return {
    view: 'activity-logged',
    cardText: `Your .fit file is ready (link valid 1 hour): ${fitUrl}. Want help uploading it to Strava?`,
    text: `Generated a valid .fit file (${fitBytes.length} bytes, link valid 1 hour): ${fitUrl}\nTo upload to Strava, open https://www.strava.com/upload/select (or ask your hosted assistant to upload it for you).`,
    structuredContent: {
      activity_id: act.id,
      format: 'fit',
      bytes: fitBytes.length,
      fit_url: fitUrl,
      expires_in_seconds: 3600,
    },
    next_actions: nextActions,
  };
}

// 14. export_my_data

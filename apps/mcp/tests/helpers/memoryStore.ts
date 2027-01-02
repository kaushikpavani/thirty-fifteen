import type {
  ActivityRecord,
  AuditEventRecord,
  DailyReadinessRecord,
  DailyTrainingLoad,
  EventRecord,
  GoalRecord,
  ObservationRecord,
  PowerCurvePoint,
  ProfileQuestionLogRecord,
  RiderProfile,
  TrainingPlan,
} from '@pedalcrew/coach-core';
import {
  DERIVED_METRICS_VERSION,
  recomputeActivityDerivedMetrics,
  recomputeDailyTrainingLoadSeries,
} from '@pedalcrew/coach-core';
import {
  buildObservationDedupeKey,
  DEFAULT_SOURCE_PRIORITIES,
  observationsOverlap,
  pickPrimaryObservationId,
} from '../../lib/ingest/adapters';
import type { RideAccountStatusRecord } from '../../lib/mcp/accountSetup';
import type {
  LocalClubRecord,
  RideOptionPickRecord,
  RiderClubMembershipRecord,
} from '../../lib/mcp/rideOptions';
import {
  DEFAULT_PREFS,
  DEFAULT_PROFILE,
  observationToMeasurement,
  type ExternalConnectionRow,
  type LocalRideResultRecord,
  type PedalCrewStore,
} from '../../lib/mcp/store/types';

export function createMemoryStore(
  userId = '00000000-0000-4000-8000-000000000001',
  userEmail = 'rider@example.com',
  userDisplayName: string | null = null,
  seed?: { profile?: Partial<RiderProfile>; localClubs?: LocalClubRecord[] }
): PedalCrewStore {
  let profile: RiderProfile = { ...DEFAULT_PROFILE(userId, userEmail, userDisplayName), ...(seed?.profile ?? {}), user_id: userId };
  let prefs = DEFAULT_PREFS(userId);
  const activities: ActivityRecord[] = [];
  const powerCurve: PowerCurvePoint[] = [];
  const observations: ObservationRecord[] = [];
  const userPriorities = new Map<string, string[]>();
  const dailyLoad: DailyTrainingLoad[] = [];
  const dailyReadiness = new Map<string, DailyReadinessRecord>();
  const goals: GoalRecord[] = [];
  const events: EventRecord[] = [];
  const localRideResults: LocalRideResultRecord[] = [];
  const localClubs: LocalClubRecord[] = seed?.localClubs ?? [];
  const clubMemberships: RiderClubMembershipRecord[] = [];
  const rideOptionPicks: RideOptionPickRecord[] = [];
  const rideAccountStatuses: RideAccountStatusRecord[] = [];
  const profileQuestionLog: ProfileQuestionLogRecord[] = [];
  const sentBriefEmailKeys = new Set<string>();
  const plans = new Map<string, TrainingPlan>();
  const connections = new Map<string, ExternalConnectionRow>();
  const activityStreams = new Map<string, Record<string, unknown>>();
  const idempotency = new Map<string, unknown>();
  const auditEvents: AuditEventRecord[] = [];
  let seq = 1;
  const nextId = (p: string) => `${p}-${seq++}`;

  return {
    userId,
    userEmail,
    userDisplayName,
    async getProfile() { return { ...profile }; },
    async upsertProfile(patch) { profile = { ...profile, ...patch, user_id: userId }; return { ...profile }; },
    async listActivities() { return [...activities]; },
    async getActivityById(id) { return activities.find((a) => a.id === id) ?? null; },
    async insertActivity(act, pc = []) {
      const saved: ActivityRecord = { ...act, id: nextId('act'), user_id: userId };
      activities.unshift(saved);
      for (const p of pc) powerCurve.push({ activity_id: saved.id, user_id: userId, ...p });
      return saved;
    },
    async updateActivity(id, patch, pc = []) {
      const idx = activities.findIndex((a) => a.id === id);
      if (idx < 0) throw new Error('Activity not found');
      activities[idx] = { ...activities[idx], ...patch, id, user_id: userId };
      for (const p of pc) {
        const pIdx = powerCurve.findIndex((x) => x.activity_id === id && x.duration_s === p.duration_s);
        if (pIdx >= 0) powerCurve[pIdx] = { activity_id: id, user_id: userId, ...p };
        else powerCurve.push({ activity_id: id, user_id: userId, ...p });
      }
      return activities[idx];
    },
    async saveActivityStream(input) {
      const storagePath = input.rawBytes ? `${userId}/${input.activity_id}.${input.file_format}` : null;
      activityStreams.set(input.activity_id, {
        activity_id: input.activity_id,
        user_id: userId,
        file_format: input.file_format,
        storage_path: storagePath,
        file_size_bytes: input.rawBytes ? input.rawBytes.length : null,
        sample_count: input.sample_count,
        streams: input.streams,
      });
      return { storage_path: storagePath };
    },
    async recordRideSync(source) {
      const now = new Date().toISOString();
      prefs = { ...prefs, last_ride_sync_at: now, last_ride_sync_source: source };
      return now;
    },
    async revokeIntervalsOAuth() {
      const prev = connections.get('intervals_icu');
      connections.set('intervals_icu', { ...(prev ?? { provider: 'intervals_icu' }), provider: 'intervals_icu', status: 'revoked' });
      return { revokedRemote: false };
    },
    async listPowerCurve() { return [...powerCurve]; },
    async listDailyLoad() { return [...dailyLoad]; },
    async getDailyReadiness(localDate) { return dailyReadiness.get(localDate) ?? null; },
    async listDailyReadiness(limit = 60) {
      return Array.from(dailyReadiness.values()).sort((a, b) => b.local_date.localeCompare(a.local_date)).slice(0, limit);
    },
    async upsertDailyReadiness(record) {
      const saved: DailyReadinessRecord = { ...record, id: dailyReadiness.get(record.local_date)?.id ?? nextId('rdy'), user_id: userId };
      dailyReadiness.set(record.local_date, saved);
      return saved;
    },
    async listObservationTypes() { return []; },
    async getSourcePriorities() {
      const merged: Record<string, { source_order: string[]; overlap_window_minutes: number }> = { ...DEFAULT_SOURCE_PRIORITIES };
      for (const [tc, order] of userPriorities.entries()) {
        merged[tc] = { source_order: order, overlap_window_minutes: merged[tc]?.overlap_window_minutes ?? 720 };
      }
      return merged;
    },
    async setUserSourcePriority(typeCode, sourceOrder) {
      userPriorities.set(typeCode, [...sourceOrder]);
    },
    async listObservations(opts) {
      let rows = [...observations];
      if (opts?.typeCode) rows = rows.filter((o) => o.type_code === opts.typeCode);
      if (opts?.primaryOnly) rows = rows.filter((o) => o.is_primary);
      rows.sort((a, b) => b.start_at.localeCompare(a.start_at));
      return opts?.limit ? rows.slice(0, opts.limit) : rows;
    },
    async upsertObservations(items) {
      const priorities = await this.getSourcePriorities();
      const saved: ObservationRecord[] = [];
      let deduped = 0;
      let primaryChanged = 0;
      const nowIso = new Date().toISOString();

      for (const item of items) {
        const existingIdx = observations.findIndex((o) => o.dedupe_key === item.dedupe_key);
        let row: ObservationRecord;
        if (existingIdx >= 0) {
          deduped++;
          row = {
            ...observations[existingIdx],
            ...item,
            id: observations[existingIdx].id,
            user_id: userId,
            ingested_at: nowIso,
            updated_at: nowIso,
          };
          observations[existingIdx] = row;
        } else {
          row = {
            ...item,
            id: nextId('obs'),
            user_id: userId,
            is_primary: true,
            ingested_at: nowIso,
            created_at: nowIso,
            updated_at: nowIso,
          };
          observations.unshift(row);
        }

        const prio = priorities[item.type_code] ?? { source_order: [], overlap_window_minutes: 720 };
        const peers = observations.filter(
          (o) => o.type_code === item.type_code && observationsOverlap(o, row, prio.overlap_window_minutes)
        );
        if (peers.length > 1) {
          const winnerId = pickPrimaryObservationId(peers, prio.source_order);
          for (const peer of peers) {
            const shouldBePrimary = peer.id === winnerId;
            if (peer.is_primary !== shouldBePrimary) {
              peer.is_primary = shouldBePrimary;
              primaryChanged++;
            }
          }
          row = peers.find((p) => p.id === row.id) ?? row;
        }
        saved.push({ ...row });
      }
      return { saved, deduped, primaryChanged };
    },
    async recomputeDerivedMetrics() {
      const nowIso = new Date().toISOString();
      const thresholds = {
        ftp_w: profile.ftp_w ?? null,
        lthr_bpm: profile.lthr_bpm ?? null,
        max_hr_bpm: profile.max_hr_bpm ?? null,
        resting_hr_bpm: profile.resting_hr_bpm ?? null,
      };
      for (let i = 0; i < activities.length; i++) {
        const { patch } = recomputeActivityDerivedMetrics(activities[i], thresholds, undefined, nowIso);
        activities[i] = { ...activities[i], ...patch };
      }
      const series = recomputeDailyTrainingLoadSeries(userId, activities, nowIso);
      dailyLoad.length = 0;
      dailyReadiness.clear();
      dailyLoad.push(...series);
      if (profile.ftp_w != null) {
        profile = { ...profile, ftp_derived_version: DERIVED_METRICS_VERSION, ftp_derived_at: nowIso };
      }
      return { activitiesUpdated: activities.length, loadDaysUpdated: series.length, derivedVersion: DERIVED_METRICS_VERSION };
    },
    async listMeasurements(limit = 500) {
      const obs = await this.listObservations({ primaryOnly: true, limit });
      return obs.map(observationToMeasurement);
    },
    async insertMeasurement(m) {
      const startAt = new Date().toISOString();
      const { saved } = await this.upsertObservations([
        {
          type_code: m.type_code,
          start_at: startAt,
          end_at: null,
          local_date: m.local_date,
          value_num: m.value ?? null,
          value_text: m.text_value ?? null,
          unit: m.unit ?? null,
          original_value: m.value ?? null,
          original_unit: m.unit ?? null,
          source: m.source,
          source_record_id: m.source_record_id ?? null,
          confidence: m.source === 'manual' ? 0.5 : 0.85,
          dedupe_key: buildObservationDedupeKey({
            source: m.source,
            type_code: m.type_code,
            source_record_id: m.source_record_id ?? null,
            start_at: startAt,
            local_date: m.local_date,
          }),
          raw_payload: m.raw_payload ?? null,
          metadata: m.metadata ?? {},
          actor: m.actor ?? 'rider',
          schema_version: 1,
        },
      ]);
      return observationToMeasurement(saved[0]);
    },
    async listGoals() { return [...goals]; },
    async upsertGoal(g) {
      if (g.id) {
        const idx = goals.findIndex((x) => x.id === g.id);
        if (idx >= 0) {
          goals[idx] = { ...goals[idx], ...g } as GoalRecord;
          return goals[idx];
        }
      }
      const saved: GoalRecord = {
        id: nextId('goal'),
        user_id: userId,
        title: g.title,
        measure: g.measure,
        measure_params: g.measure_params ?? {},
        baseline: g.baseline ?? null,
        target: g.target ?? null,
        deadline: g.deadline ?? null,
        priority: g.priority ?? 2,
        why: g.why ?? null,
        status: g.status ?? 'active',
      };
      goals.push(saved);
      return saved;
    },
    async listEvents() { return [...events]; },
    async upsertEvent(ev) {
      if (ev.id) {
        const idx = events.findIndex((x) => x.id === ev.id);
        if (idx >= 0) {
          events[idx] = { ...events[idx], ...ev } as EventRecord;
          return events[idx];
        }
      }
      const saved: EventRecord = {
        id: nextId('ev'),
        user_id: userId,
        title: ev.title,
        event_date: ev.event_date,
        start_time_local: ev.start_time_local ?? null,
        distance_m: ev.distance_m ?? null,
        elevation_gain_m: ev.elevation_gain_m ?? null,
        start_location: ev.start_location ?? null,
        source_url: ev.source_url ?? null,
        priority: ev.priority ?? 'B',
        status: ev.status ?? 'planned',
      };
      events.push(saved);
      return saved;
    },
    async cancelEvent(eventId) {
      const ev = events.find((e) => e.id === eventId);
      if (!ev) return null;
      ev.status = 'cancelled';
      return ev;
    },
    async saveLocalRideResults(rides) {
      const now = new Date().toISOString();
      const saved: LocalRideResultRecord[] = [];
      for (const r of rides) {
        const idx = localRideResults.findIndex((x) => x.dedupe_key === r.dedupe_key);
        const row: LocalRideResultRecord = {
          ...r,
          id: idx >= 0 ? localRideResults[idx].id : nextId('lr'),
          user_id: userId,
          created_at: idx >= 0 ? localRideResults[idx].created_at : now,
          updated_at: now,
        };
        if (idx >= 0) localRideResults[idx] = row;
        else localRideResults.push(row);
        saved.push(row);
      }
      return saved;
    },
    async listLocalRideResults(city) {
      return localRideResults
        .filter((r) => (!city || r.city === city))
        .sort((a, b) => a.ride_date.localeCompare(b.ride_date));
    },
    async getTrainingPlan(weekStart) { return plans.get(weekStart) ?? null; },
    async saveTrainingPlan(plan) { plans.set(plan.week_start, plan); return plan; },
    async getPrefs() { return { ...prefs }; },
    async upsertPrefs(patch) { prefs = { ...prefs, ...patch, user_id: userId }; return { ...prefs }; },
    async stampBriefViewed() { prefs.last_brief_viewed_at = new Date().toISOString(); prefs.unanswered_nudges = 0; },
    async listConnections() { return [...connections.values()]; },
    async upsertConnection(provider, status) {
      const row: ExternalConnectionRow = { provider, status, last_synced_at: null };
      connections.set(provider, row);
      return row;
    },
    async getIdempotent<T>(toolName: string, clientId?: string) {
      if (!clientId) return null;
      return (idempotency.get(`${toolName}:${clientId}`) as T | undefined) ?? null;
    },
    async saveIdempotent(toolName, clientId, value) {
      if (!clientId) return;
      idempotency.set(`${toolName}:${clientId}`, value);
    },
    async uploadExportFile(path) {
      return `https://heypedalcrew.com/signed-test/${path}?token=test`;
    },
    async recordAuditEvent(event) {
      auditEvents.unshift({
        id: nextId('evt'),
        user_id: userId,
        at: new Date().toISOString(),
        event_type: event.event_type,
        source: event.source ?? 'mcp',
        actor: event.actor ?? 'rider',
        client_name: event.client_name ?? null,
        tool_name: event.tool_name ?? null,
        entity_type: event.entity_type ?? null,
        entity_id: event.entity_id ?? null,
        detail: event.detail ?? {},
      });
    },
    async listAuditEvents(limit = 500) {
      return auditEvents.slice(0, limit);
    },
    async ensureLoginEventLogged(clientName = null) {
      const hasFirst = auditEvents.some((e) => e.event_type === 'first_connect');
      if (!hasFirst) {
        await this.recordAuditEvent({ event_type: 'first_connect', source: 'oauth', actor: 'rider', client_name: clientName });
        return { firstConnect: true };
      }
      return { firstConnect: false };
    },
    async listLocalClubs(areaKey) {
      return localClubs.filter((c) => c.area_key === areaKey);
    },
    async upsertLocalClubs(clubs) {
      const saved: LocalClubRecord[] = [];
      for (const c of clubs) {
        const idx = localClubs.findIndex((x) => x.dedupe_key === c.dedupe_key);
        if (idx >= 0) {
          localClubs[idx] = { ...localClubs[idx], ...c, id: localClubs[idx].id };
          saved.push(localClubs[idx]);
        } else {
          const rec: LocalClubRecord = { ...c, id: nextId('club') };
          localClubs.push(rec);
          saved.push(rec);
        }
      }
      return saved;
    },
    async listClubMemberships() {
      return [...clubMemberships];
    },
    async upsertClubMembership(input) {
      const cleanName = input.club_name.trim();
      const idx = clubMemberships.findIndex((m) => m.club_name.toLowerCase() === cleanName.toLowerCase());
      if (idx >= 0) {
        clubMemberships[idx] = {
          ...clubMemberships[idx],
          club_id: input.club_id ?? clubMemberships[idx].club_id ?? null,
          club_url: input.club_url ?? clubMemberships[idx].club_url ?? null,
          calendar_url: input.calendar_url ?? clubMemberships[idx].calendar_url ?? null,
          ride_types: input.ride_types && input.ride_types.length > 0 ? input.ride_types : clubMemberships[idx].ride_types,
          source: input.source ?? clubMemberships[idx].source,
          status: input.status ?? 'active',
        };
        return clubMemberships[idx];
      }
      const rec: RiderClubMembershipRecord = {
        id: nextId('mem'),
        user_id: userId,
        club_id: input.club_id ?? null,
        club_name: cleanName,
        club_url: input.club_url ?? null,
        calendar_url: input.calendar_url ?? null,
        ride_types: input.ride_types ?? [],
        source: input.source ?? 'rider',
        status: input.status ?? 'active',
        created_at: new Date().toISOString(),
      };
      clubMemberships.unshift(rec);
      return rec;
    },
    async sendPreRideBriefEmailNow(brief) {
      const to = profile.email || userEmail;
      if (!to) return { sent: false, to: null, skippedReason: 'no_email_on_account' };
      const bucket10m = Math.floor(Date.now() / 600_000);
      const key = `pre-ride-ondemand/${userId}/${brief.date}/${bucket10m}`;
      if (sentBriefEmailKeys.has(key)) {
        return { sent: false, alreadySent: true, to, skippedReason: 'already_sent' };
      }
      sentBriefEmailKeys.add(key);
      return { sent: true, alreadySent: false, to };
    },
    async listRideAccountStatuses() {
      return [...rideAccountStatuses].sort((a, b) => a.service.localeCompare(b.service));
    },
    async upsertRideAccountStatus(input) {
      const now = new Date().toISOString();
      const svc = input.service.trim().toLowerCase();
      const existing = rideAccountStatuses.find((r) => r.service === svc);
      if (existing) {
        existing.service_label = input.service_label.trim();
        if (input.service_url !== undefined) existing.service_url = input.service_url;
        if (input.capabilities) existing.capabilities = input.capabilities;
        existing.status = input.status;
        if (input.linked_to) existing.linked_to = input.linked_to;
        existing.checked_at = input.checked_at ?? now;
        existing.updated_at = now;
        return existing;
      }
      const rec: RideAccountStatusRecord = {
        id: nextId('acct'),
        user_id: userId,
        service: svc,
        service_label: input.service_label.trim(),
        service_url: input.service_url ?? null,
        capabilities: input.capabilities ?? [],
        status: input.status,
        linked_to: input.linked_to ?? [],
        checked_at: input.checked_at ?? now,
        updated_at: now,
      };
      rideAccountStatuses.push(rec);
      return rec;
    },
    async listRideOptionPicks(opts) {
      let rows = [...rideOptionPicks].sort((a, b) => b.plan_date.localeCompare(a.plan_date));
      if (opts?.fromDate) rows = rows.filter((r) => r.plan_date >= opts.fromDate!);
      return rows.slice(0, opts?.limit ?? 100);
    },
    async saveRideOptionPick(input) {
      const rec: RideOptionPickRecord = {
        ...input,
        id: nextId('pick'),
        user_id: userId,
        picked_at: new Date().toISOString(),
      };
      rideOptionPicks.unshift(rec);
      return rec;
    },
    async updateRideOptionPickDetails(pickId, patch) {
      const row = rideOptionPicks.find((r) => r.id === pickId);
      if (!row) return null;
      Object.assign(row, patch);
      return row;
    },
    async updateRideOptionPickAdherence(pickId, patch) {
      const row = rideOptionPicks.find((r) => r.id === pickId);
      if (row) {
        row.adherence_status = patch.adherence_status;
        row.adherence_summary = patch.adherence_summary;
        row.adherence_detail = patch.adherence_detail;
        row.matched_activity_id = patch.matched_activity_id;
      }
    },
    async listProfileQuestionLog() {
      return profileQuestionLog.map((r) => ({ ...r }));
    },
    async upsertProfileQuestionLog(input) {
      const nowIso = new Date().toISOString();
      const idx = profileQuestionLog.findIndex((r) => r.field_id === input.field_id);
      if (idx >= 0) {
        const updated: ProfileQuestionLogRecord = {
          ...profileQuestionLog[idx],
          ...input,
          user_id: userId,
          updated_at: nowIso,
        };
        profileQuestionLog[idx] = updated;
        return { ...updated };
      }
      const created: ProfileQuestionLogRecord = {
        ...input,
        id: nextId('pql'),
        user_id: userId,
        created_at: nowIso,
        updated_at: nowIso,
      };
      profileQuestionLog.push(created);
      return { ...created };
    },
    async exportAllUserData() {
      const planRows = Array.from(plans.values()).map((p) => ({
        week_start: p.week_start,
        philosophy: p.philosophy,
        involvement: p.involvement,
        target_hours: p.target_hours,
        summary: p.summary,
        locked_by_human_coach: p.locked_by_human_coach,
      }));
      const planDayRows = Array.from(plans.values()).flatMap((p) =>
        p.days.map((d) => ({ week_start: p.week_start, ...d }))
      );
      return {
        exported_at: new Date().toISOString(),
        user_id: userId,
        rider_profiles: [{ ...profile } as unknown as Record<string, unknown>],
        activities: activities as unknown as Record<string, unknown>[],
        activity_power_curve: powerCurve as unknown as Record<string, unknown>[],
        activity_laps: [],
        activity_streams: Array.from(activityStreams.values()),
        daily_training_load: dailyLoad as unknown as Record<string, unknown>[],
        daily_readiness: Array.from(dailyReadiness.values()) as unknown as Record<string, unknown>[],
        observations: observations as unknown as Record<string, unknown>[],
        user_source_priorities: Array.from(userPriorities.entries()).map(([type_code, source_order]) => ({ user_id: userId, type_code, source_order })),
        observation_types: [],
        goals: goals as unknown as Record<string, unknown>[],
        events: events as unknown as Record<string, unknown>[],
        training_plans: planRows as unknown as Record<string, unknown>[],
        plan_days: planDayRows as unknown as Record<string, unknown>[],
        external_connections: Array.from(connections.values()) as unknown as Record<string, unknown>[],
        ride_account_statuses: rideAccountStatuses as unknown as Record<string, unknown>[],
        local_ride_results: localRideResults as unknown as Record<string, unknown>[],
        rider_club_memberships: clubMemberships as unknown as Record<string, unknown>[],
        ride_option_picks: rideOptionPicks as unknown as Record<string, unknown>[],
        profile_question_log: profileQuestionLog as unknown as Record<string, unknown>[],
        daily_loop_prefs: [{ ...prefs } as unknown as Record<string, unknown>],
        daily_loop_sends: [],
        mcp_write_idempotency: Array.from(idempotency.entries()).map(([k, v]) => ({ key: k, response_json: v })),
        audit_events: auditEvents as unknown as Record<string, unknown>[],
        thirty_fifteen_profiles: [],
        thirty_fifteen_devices: [],
        thirty_fifteen_app_events: [],
        thirty_fifteen_workout_sessions: [],
        thirty_fifteen_app_feedback: [],
        thirty_fifteen_connections: [],
        thirty_fifteen_imported_activities: [],
      };
    },
    async deleteAccount() {
      activities.length = 0;
      observations.length = 0;
      dailyReadiness.clear();
      userPriorities.clear();
      dailyLoad.length = 0;
      goals.length = 0;
      events.length = 0;
      localRideResults.length = 0;
      clubMemberships.length = 0;
      rideOptionPicks.length = 0;
      profileQuestionLog.length = 0;
      plans.clear();
      auditEvents.length = 0;
      return {
        deleted: true,
        storage_objects_deleted: 0,
        phone_note:
          'Your Pedal Crew account and cloud data have been permanently deleted.',
      };
    },
  };
}


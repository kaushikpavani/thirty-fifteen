import {
  asNum,
  asStr,
  buildObservationDedupeKey,
  convertToCanonicalUnit,
  deriveLocalDate,
  roundTo,
  type CanonicalObservationInput,
  type ObservationAdapter,
} from './types';

const HEALTH_CONNECT_TYPE_MAP: Record<string, { type_code: string; default_unit: string }> = {
  RestingHeartRateRecord: { type_code: 'resting_hr', default_unit: 'bpm' },
  HeartRateVariabilityRmssdRecord: { type_code: 'hrv_rmssd', default_unit: 'ms' },
  WeightRecord: { type_code: 'weight', default_unit: 'kg' },
  BodyFatRecord: { type_code: 'body_fat_pct', default_unit: '%' },
  LeanBodyMassRecord: { type_code: 'lean_mass', default_unit: 'kg' },
  StepsRecord: { type_code: 'steps', default_unit: 'steps' },
  Vo2MaxRecord: { type_code: 'vo2max', default_unit: 'ml/kg/min' },
  RespiratoryRateRecord: { type_code: 'respiratory_rate', default_unit: 'rpm' },
  OxygenSaturationRecord: { type_code: 'spo2_pct', default_unit: '%' },
};

/**
 * Normalizes Android Google Health Connect payloads (sleep sessions with stages,
 * resting HR, HRV RMSSD, weight, body composition, steps, VO2max, or records[] batches)
 * into canonical Pedal Crew observations.
 */
export const googleHealthConnectAdapter: ObservationAdapter = {
  source: 'google_health_connect',
  normalize(payload, ctx) {
    const out: CanonicalObservationInput[] = [];
    const device = asStr(payload.device) ?? asStr(payload.dataOrigin) ?? ctx.device ?? 'Google Health Connect';
    const actor = ctx.actor ?? 'host_assistant';
    const baseRecordId = asStr(payload.id) ?? asStr(payload.source_record_id);
    const baseStart =
      asStr(payload.start_at) ??
      asStr(payload.startTime) ??
      ctx.defaultStartAt ??
      `${ctx.defaultLocalDate}T07:00:00Z`;
    const localDate = deriveLocalDate(asStr(payload.local_date) ?? asStr(payload.date) ?? baseStart, ctx.defaultLocalDate);

    // 1. Sleep session (SleepSessionRecord or sleep object)
    const sleep = (
      payload.sleep && typeof payload.sleep === 'object'
        ? payload.sleep
        : payload.sleepSession && typeof payload.sleepSession === 'object'
          ? payload.sleepSession
          : payload.recordType === 'SleepSessionRecord'
            ? payload
            : null
    ) as Record<string, unknown> | null;

    if (sleep) {
      const startAt = asStr(sleep.start_at) ?? asStr(sleep.startTime) ?? baseStart;
      const endAt = asStr(sleep.end_at) ?? asStr(sleep.endTime);
      const sleepDate = deriveLocalDate(asStr(sleep.local_date) ?? endAt ?? startAt, localDate);
      const totalMin =
        asNum(sleep.total_min) ??
        asNum(sleep.duration_min) ??
        (asNum(sleep.sleep_hours) != null ? roundTo(asNum(sleep.sleep_hours)! * 60, 1) : null) ??
        (startAt && endAt ? roundTo((Date.parse(endAt) - Date.parse(startAt)) / 60_000, 1) : null);

      const remMin = asNum(sleep.rem_min);
      const deepMin = asNum(sleep.deep_min);
      const lightMin = asNum(sleep.light_min);
      const awakeMin = asNum(sleep.awake_min);
      const hasStages = remMin != null || deepMin != null || lightMin != null || awakeMin != null;

      if (totalMin != null && totalMin > 0) {
        const recId = asStr(sleep.id) ?? baseRecordId ?? `ghc-sleep-${sleepDate}`;
        out.push({
          type_code: 'sleep_session',
          start_at: startAt,
          end_at: endAt ?? null,
          local_date: sleepDate,
          value_num: roundTo(totalMin, 1),
          value_json: hasStages
            ? {
                total_min: roundTo(totalMin, 1),
                ...(remMin != null ? { rem_min: roundTo(remMin, 1) } : {}),
                ...(deepMin != null ? { deep_min: roundTo(deepMin, 1) } : {}),
                ...(lightMin != null ? { light_min: roundTo(lightMin, 1) } : {}),
                ...(awakeMin != null ? { awake_min: roundTo(awakeMin, 1) } : {}),
              }
            : { total_min: roundTo(totalMin, 1) },
          unit: 'min',
          original_value: roundTo(totalMin, 1),
          original_unit: 'min',
          source: 'google_health_connect',
          source_record_id: recId,
          device,
          confidence: 0.9,
          dedupe_key: buildObservationDedupeKey({
            source: 'google_health_connect',
            type_code: 'sleep_session',
            source_record_id: recId,
            start_at: startAt,
            end_at: endAt ?? null,
            local_date: sleepDate,
          }),
          raw_payload: sleep,
          actor,
        });
      }
    }

    const pushNum = (typeCode: string, rawVal: number | null, unit: string, startAt = baseStart, recId?: string | null) => {
      if (rawVal == null) return;
      const conv = convertToCanonicalUnit(typeCode, rawVal, unit);
      if (conv.value_num == null) return;
      const d = deriveLocalDate(startAt, localDate);
      const id = recId ?? (baseRecordId ? `${baseRecordId}:${typeCode}` : null);
      out.push({
        type_code: typeCode,
        start_at: startAt,
        local_date: d,
        value_num: conv.value_num,
        unit: conv.unit,
        original_value: conv.original_value,
        original_unit: conv.original_unit,
        source: 'google_health_connect',
        source_record_id: id,
        device,
        confidence: 0.9,
        dedupe_key: buildObservationDedupeKey({
          source: 'google_health_connect',
          type_code: typeCode,
          source_record_id: id,
          start_at: startAt,
          local_date: d,
        }),
        raw_payload: payload,
        actor,
      });
    };

    // 2. Direct fields (flattened Health Connect summary)
    pushNum('resting_hr', asNum(payload.resting_hr) ?? asNum(payload.restingHeartRate) ?? asNum(payload.resting_hr_bpm), 'bpm');
    pushNum('hrv_rmssd', asNum(payload.hrv_rmssd) ?? asNum(payload.heartRateVariabilityRmssd) ?? asNum(payload.hrv_ms), 'ms');
    const wt = asNum(payload.weight_kg) ?? asNum(payload.weight);
    if (wt != null) pushNum('weight', wt, asStr(payload.weight_unit) ?? 'kg');
    pushNum('body_fat_pct', asNum(payload.body_fat_pct) ?? asNum(payload.bodyFatPct), '%');
    pushNum('steps', asNum(payload.steps), 'steps');
    pushNum('vo2max', asNum(payload.vo2max) ?? asNum(payload.vo2Max), 'ml/kg/min');

    // 3. Health Connect records[] array
    const records = Array.isArray(payload.records) ? payload.records : [];
    for (const item of records) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const recordType = asStr(rec.recordType) ?? asStr(rec.type);
      const mapped = recordType ? HEALTH_CONNECT_TYPE_MAP[recordType] : undefined;
      if (!mapped) continue;
      const val = asNum(rec.value) ?? asNum(rec.beatsPerMinute) ?? asNum(rec.heartRateVariabilityMillis) ?? asNum(rec.count);
      const unit = asStr(rec.unit) ?? mapped.default_unit;
      const startAt = asStr(rec.time) ?? asStr(rec.startTime) ?? asStr(rec.start_at) ?? baseStart;
      pushNum(mapped.type_code, val, unit, startAt, asStr(rec.id));
    }

    return out;
  },
};

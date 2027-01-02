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

/**
 * Normalizes Garmin Connect wellness payloads (HRV, RHR, sleep stages, steps, VO2max, weight).
 */
export const garminAdapter: ObservationAdapter = {
  source: 'garmin',
  normalize(payload, ctx) {
    const out: CanonicalObservationInput[] = [];
    const device = asStr(payload.device) ?? ctx.device ?? 'Garmin';
    const actor = ctx.actor ?? 'host_assistant';
    const recId = asStr(payload.id) ?? asStr(payload.source_record_id);
    const startAt = asStr(payload.start_at) ?? asStr(payload.recorded_at) ?? ctx.defaultStartAt ?? new Date().toISOString();
    const endAt = asStr(payload.end_at) ?? null;
    const localDate = asStr(payload.local_date) ?? asStr(payload.calendarDate) ?? deriveLocalDate(startAt, ctx.defaultLocalDate);

    const pushNum = (typeCode: string, val: number | null, unit: string, intervalEnd?: string | null) => {
      if (val == null) return;
      const conv = convertToCanonicalUnit(typeCode, val, unit);
      out.push({
        type_code: typeCode,
        start_at: startAt,
        end_at: intervalEnd ?? null,
        local_date: localDate,
        value_num: conv.value_num,
        unit: conv.unit,
        original_value: conv.original_value,
        original_unit: conv.original_unit,
        source: 'garmin',
        source_record_id: recId,
        device,
        confidence: 0.9,
        dedupe_key: buildObservationDedupeKey({
          source: 'garmin',
          type_code: typeCode,
          source_record_id: recId,
          start_at: startAt,
          end_at: intervalEnd ?? null,
          local_date: localDate,
        }),
        raw_payload: payload,
        actor,
        schema_version: 1,
      });
    };

    pushNum('hrv_rmssd', asNum(payload.hrv_rmssd) ?? asNum(payload.lastNightAvg) ?? asNum(payload.hrv_ms), 'ms');
    pushNum('resting_hr', asNum(payload.resting_hr) ?? asNum(payload.restingHeartRate) ?? asNum(payload.resting_hr_bpm), 'bpm');
    pushNum('steps', asNum(payload.steps) ?? asNum(payload.totalSteps), 'steps', endAt);
    pushNum('vo2max', asNum(payload.vo2max) ?? asNum(payload.vo2MaxValue), 'ml/kg/min');
    pushNum('readiness_score', asNum(payload.trainingReadiness) ?? asNum(payload.bodyBatteryHighest) ?? asNum(payload.readiness_score), 'score');

    const wt = asNum(payload.weight_kg) ?? asNum(payload.weight);
    if (wt != null) {
      pushNum('weight_kg', wt, asStr(payload.weight_unit) ?? 'kg');
    }

    const deepS = asNum(payload.deepSleepSeconds);
    const remS = asNum(payload.remSleepSeconds);
    const lightS = asNum(payload.lightSleepSeconds);
    const awakeS = asNum(payload.awakeSleepSeconds);
    if (deepS != null || remS != null || lightS != null) {
      const deepMin = deepS != null ? roundTo(deepS / 60, 1) : 0;
      const remMin = remS != null ? roundTo(remS / 60, 1) : 0;
      const lightMin = lightS != null ? roundTo(lightS / 60, 1) : 0;
      const awakeMin = awakeS != null ? roundTo(awakeS / 60, 1) : 0;
      const totalMin = roundTo(deepMin + remMin + lightMin, 1);
      const score = asNum(payload.sleepScore);
      out.push({
        type_code: 'sleep_session',
        start_at: startAt,
        end_at: endAt,
        local_date: localDate,
        value_num: totalMin,
        value_json: {
          total_min: totalMin,
          deep_min: deepMin,
          rem_min: remMin,
          light_min: lightMin,
          awake_min: awakeMin,
          ...(score != null ? { score } : {}),
        },
        unit: 'min',
        original_value: totalMin,
        original_unit: 'min',
        source: 'garmin',
        source_record_id: recId,
        device,
        confidence: 0.9,
        dedupe_key: buildObservationDedupeKey({
          source: 'garmin',
          type_code: 'sleep_session',
          source_record_id: recId,
          start_at: startAt,
          end_at: endAt,
          local_date: localDate,
        }),
        raw_payload: payload,
        actor,
        schema_version: 1,
      });
    }

    return out;
  },
};

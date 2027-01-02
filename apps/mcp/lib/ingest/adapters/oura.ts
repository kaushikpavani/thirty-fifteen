import {
  asNum,
  asStr,
  buildObservationDedupeKey,
  deriveLocalDate,
  roundTo,
  type CanonicalObservationInput,
  type ObservationAdapter,
} from './types';

export const ouraAdapter: ObservationAdapter = {
  source: 'oura',
  normalize(payload, ctx) {
    const out: CanonicalObservationInput[] = [];
    const device = asStr(payload.device) ?? ctx.device ?? 'Oura Ring';
    const actor = ctx.actor ?? 'host_assistant';
    const recId = asStr(payload.id) ?? asStr(payload.source_record_id);
    const startAt = asStr(payload.bedtime_start) ?? asStr(payload.start_at) ?? ctx.defaultStartAt ?? new Date().toISOString();
    const endAt = asStr(payload.bedtime_end) ?? asStr(payload.end_at) ?? null;
    const localDate = asStr(payload.day) ?? asStr(payload.local_date) ?? deriveLocalDate(endAt ?? startAt, ctx.defaultLocalDate);

    const pushNum = (typeCode: string, val: number | null, unit: string) => {
      if (val == null) return;
      out.push({
        type_code: typeCode,
        start_at: endAt ?? startAt,
        end_at: null,
        local_date: localDate,
        value_num: roundTo(val, 2),
        unit,
        original_value: val,
        original_unit: unit,
        source: 'oura',
        source_record_id: recId,
        device,
        confidence: 0.9,
        dedupe_key: buildObservationDedupeKey({
          source: 'oura',
          type_code: typeCode,
          source_record_id: recId,
          start_at: endAt ?? startAt,
          local_date: localDate,
        }),
        raw_payload: payload,
        actor,
        schema_version: 1,
      });
    };

    pushNum('hrv_rmssd', asNum(payload.average_hrv) ?? asNum(payload.hrv_rmssd), 'ms');
    pushNum('resting_hr', asNum(payload.lowest_heart_rate) ?? asNum(payload.resting_hr), 'bpm');
    pushNum('readiness_score', asNum(payload.readiness_score) ?? asNum(payload.score), 'score');
    pushNum('skin_temp_delta_c', asNum(payload.temperature_deviation) ?? asNum(payload.skin_temp_delta_c), 'C');

    const deepS = asNum(payload.deep_sleep_duration);
    const remS = asNum(payload.rem_sleep_duration);
    const lightS = asNum(payload.light_sleep_duration);
    const awakeS = asNum(payload.awake_time);
    if (deepS != null || remS != null || lightS != null) {
      const deepMin = deepS != null ? roundTo(deepS / 60, 1) : 0;
      const remMin = remS != null ? roundTo(remS / 60, 1) : 0;
      const lightMin = lightS != null ? roundTo(lightS / 60, 1) : 0;
      const awakeMin = awakeS != null ? roundTo(awakeS / 60, 1) : 0;
      const totalMin = roundTo(deepMin + remMin + lightMin, 1);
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
          ...(asNum(payload.efficiency) != null ? { efficiency_pct: asNum(payload.efficiency) } : {}),
        },
        unit: 'min',
        original_value: totalMin,
        original_unit: 'min',
        source: 'oura',
        source_record_id: recId,
        device,
        confidence: 0.9,
        dedupe_key: buildObservationDedupeKey({
          source: 'oura',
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

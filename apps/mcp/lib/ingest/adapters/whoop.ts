import {
  asNum,
  asStr,
  buildObservationDedupeKey,
  deriveLocalDate,
  roundTo,
  type AdapterContext,
  type CanonicalObservationInput,
  type ObservationAdapter,
} from './types';

/**
 * Normalizes Whoop payloads (sleep session with stages, recovery/HRV/RHR, daily strain)
 * into canonical Pedal Crew observations.
 */
export const whoopAdapter: ObservationAdapter = {
  source: 'whoop',
  normalize(payload, ctx) {
    const out: CanonicalObservationInput[] = [];
    const device = asStr(payload.device) ?? ctx.device ?? 'WHOOP 4.0';
    const actor = ctx.actor ?? 'host_assistant';
    const baseRecordId = asStr(payload.id) ?? asStr(payload.source_record_id) ?? asStr(payload.cycle_id);

    // 1. Sleep session (interval with stage components)
    const sleep = (payload.sleep && typeof payload.sleep === 'object' ? payload.sleep : payload) as Record<string, unknown>;
    const sleepStart = asStr(sleep.start) ?? asStr(sleep.start_at) ?? asStr(payload.start_at);
    const sleepEnd = asStr(sleep.end) ?? asStr(sleep.end_at) ?? asStr(payload.end_at);
    const stageSummary = (sleep.stage_summary ?? sleep.stages ?? payload.stages) as Record<string, unknown> | undefined;

    if (stageSummary || (sleepStart && sleepEnd && (sleep.sleep_performance_percentage != null || payload.sleep != null || payload.type === 'sleep'))) {
      const sStart = sleepStart ?? ctx.defaultStartAt ?? new Date().toISOString();
      const sEnd = sleepEnd ?? null;
      const localDate = asStr(sleep.local_date) ?? asStr(payload.local_date) ?? deriveLocalDate(sEnd ?? sStart, ctx.defaultLocalDate);
      const msToMin = (ms: number | null) => (ms != null ? roundTo(ms / 60_000, 1) : null);

      const deepMin =
        asNum(stageSummary?.deep_min) ??
        msToMin(asNum(stageSummary?.total_slow_wave_sleep_time_milli));
      const remMin =
        asNum(stageSummary?.rem_min) ??
        msToMin(asNum(stageSummary?.total_rem_sleep_time_milli));
      const lightMin =
        asNum(stageSummary?.light_min) ??
        msToMin(asNum(stageSummary?.total_light_sleep_time_milli));
      const awakeMin =
        asNum(stageSummary?.awake_min) ??
        msToMin(asNum(stageSummary?.total_awake_time_milli));
      const totalMin =
        asNum(stageSummary?.total_min) ??
        asNum(sleep.total_min) ??
        (deepMin != null || remMin != null || lightMin != null
          ? roundTo((deepMin ?? 0) + (remMin ?? 0) + (lightMin ?? 0), 1)
          : sStart && sEnd
            ? roundTo(Math.max(0, (Date.parse(sEnd) - Date.parse(sStart)) / 60_000), 1)
            : null);

      const efficiencyPct = asNum(sleep.sleep_efficiency_percentage) ?? asNum(sleep.efficiency_pct) ?? asNum(stageSummary?.efficiency_pct);
      const sleepScore = asNum(sleep.sleep_performance_percentage) ?? asNum(sleep.score);
      const respRate = asNum(sleep.respiratory_rate);
      const nap = typeof sleep.nap === 'boolean' ? sleep.nap : false;
      const sleepRecId = asStr(sleep.id) ?? baseRecordId;

      const components: Record<string, unknown> = {};
      if (totalMin != null) components.total_min = totalMin;
      if (deepMin != null) components.deep_min = deepMin;
      if (remMin != null) components.rem_min = remMin;
      if (lightMin != null) components.light_min = lightMin;
      if (awakeMin != null) components.awake_min = awakeMin;
      if (efficiencyPct != null) components.efficiency_pct = roundTo(efficiencyPct, 1);
      if (sleepScore != null) components.score = roundTo(sleepScore, 1);
      if (respRate != null) components.respiratory_rate = roundTo(respRate, 1);
      components.nap = nap;

      out.push({
        type_code: 'sleep_session',
        start_at: sStart,
        end_at: sEnd,
        local_date: localDate,
        value_num: totalMin,
        value_json: components,
        unit: 'min',
        original_value: totalMin,
        original_unit: 'min',
        source: 'whoop',
        source_record_id: sleepRecId,
        device,
        confidence: 0.9,
        dedupe_key: buildObservationDedupeKey({
          source: 'whoop',
          type_code: 'sleep_session',
          source_record_id: sleepRecId,
          start_at: sStart,
          end_at: sEnd,
          local_date: localDate,
        }),
        raw_payload: payload,
        raw_file_path: ctx.rawFilePath ?? null,
        actor,
        schema_version: 1,
      });

      if (totalMin != null && !nap) {
        const hours = roundTo(totalMin / 60, 2);
        out.push({
          type_code: 'sleep_hours',
          start_at: sStart,
          end_at: sEnd,
          local_date: localDate,
          value_num: hours,
          unit: 'h',
          original_value: totalMin,
          original_unit: 'min',
          source: 'whoop',
          source_record_id: sleepRecId,
          device,
          confidence: 0.9,
          dedupe_key: buildObservationDedupeKey({
            source: 'whoop',
            type_code: 'sleep_hours',
            source_record_id: sleepRecId,
            start_at: sStart,
            end_at: sEnd,
            local_date: localDate,
          }),
          raw_payload: payload,
          actor,
          schema_version: 1,
        });
      }
    }

    // 2. Recovery (HRV rMSSD, RHR, recovery_score, SpO2)
    const rec = (payload.recovery && typeof payload.recovery === 'object' ? payload.recovery : payload) as Record<string, unknown>;
    const recAt = asStr(rec.recorded_at) ?? asStr(rec.created_at) ?? asStr(payload.start_at) ?? sleepEnd ?? ctx.defaultStartAt ?? new Date().toISOString();
    const recDate = asStr(rec.local_date) ?? asStr(payload.local_date) ?? deriveLocalDate(recAt, ctx.defaultLocalDate);
    const recId = asStr(rec.id) ?? baseRecordId;

    const pushInstant = (typeCode: string, val: number | null, unit: string) => {
      if (val == null) return;
      out.push({
        type_code: typeCode,
        start_at: recAt,
        end_at: null,
        local_date: recDate,
        value_num: roundTo(val, 2),
        unit,
        original_value: val,
        original_unit: unit,
        source: 'whoop',
        source_record_id: recId,
        device,
        confidence: 0.9,
        dedupe_key: buildObservationDedupeKey({
          source: 'whoop',
          type_code: typeCode,
          source_record_id: recId,
          start_at: recAt,
          local_date: recDate,
        }),
        raw_payload: payload,
        actor,
        schema_version: 1,
      });
    };

    pushInstant('recovery_score', asNum(rec.recovery_score), 'score');
    pushInstant('hrv_rmssd', asNum(rec.hrv_rmssd_milli) ?? asNum(rec.hrv_rmssd) ?? asNum(rec.hrv_ms), 'ms');
    pushInstant('resting_hr', asNum(rec.resting_heart_rate) ?? asNum(rec.resting_hr) ?? asNum(rec.resting_hr_bpm), 'bpm');
    pushInstant('spo2_pct', asNum(rec.spo2_percentage) ?? asNum(rec.spo2_pct), '%');

    // 3. Strain (interval)
    const strainVal = asNum(payload.strain) ?? asNum((payload.cycle as Record<string, unknown> | undefined)?.strain);
    if (strainVal != null) {
      const cStart = asStr((payload.cycle as Record<string, unknown> | undefined)?.start) ?? asStr(payload.start_at) ?? recAt;
      const cEnd = asStr((payload.cycle as Record<string, unknown> | undefined)?.end) ?? asStr(payload.end_at) ?? null;
      out.push({
        type_code: 'strain',
        start_at: cStart,
        end_at: cEnd,
        local_date: recDate,
        value_num: roundTo(strainVal, 2),
        unit: 'strain',
        original_value: strainVal,
        original_unit: 'strain',
        source: 'whoop',
        source_record_id: baseRecordId,
        device,
        confidence: 0.9,
        dedupe_key: buildObservationDedupeKey({
          source: 'whoop',
          type_code: 'strain',
          source_record_id: baseRecordId,
          start_at: cStart,
          end_at: cEnd,
          local_date: recDate,
        }),
        raw_payload: payload,
        actor,
        schema_version: 1,
      });
    }

    return out;
  },
};

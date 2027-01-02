import {
  asNum,
  asStr,
  buildObservationDedupeKey,
  convertToCanonicalUnit,
  deriveLocalDate,
  type CanonicalObservationInput,
  type ObservationAdapter,
} from './types';

const HK_TYPE_MAP: Record<string, string> = {
  HKQuantityTypeIdentifierBodyMass: 'weight_kg',
  HKQuantityTypeIdentifierBodyFatPercentage: 'body_fat_pct',
  HKQuantityTypeIdentifierLeanBodyMass: 'lean_mass',
  HKQuantityTypeIdentifierRestingHeartRate: 'resting_hr',
  HKQuantityTypeIdentifierHeartRateVariabilitySDNN: 'hrv_rmssd',
  HKQuantityTypeIdentifierStepCount: 'steps',
  HKQuantityTypeIdentifierVO2Max: 'vo2max',
  HKQuantityTypeIdentifierBloodGlucose: 'glucose',
};

export const appleHealthAdapter: ObservationAdapter = {
  source: 'apple_health',
  normalize(payload, ctx) {
    const samples = Array.isArray(payload.samples)
      ? (payload.samples as Record<string, unknown>[])
      : [payload];
    const out: CanonicalObservationInput[] = [];
    const actor = ctx.actor ?? 'host_assistant';

    for (const s of samples) {
      const rawType = asStr(s.type_code) ?? asStr(s.hk_type) ?? asStr(s.type);
      if (!rawType) continue;
      const typeCode = HK_TYPE_MAP[rawType] ?? rawType;
      const startAt = asStr(s.start_at) ?? asStr(s.startDate) ?? ctx.defaultStartAt ?? new Date().toISOString();
      const endAt = asStr(s.end_at) ?? asStr(s.endDate) ?? null;
      const localDate = asStr(s.local_date) ?? deriveLocalDate(startAt, ctx.defaultLocalDate);
      const val = asNum(s.value) ?? asNum(s.value_num);
      const conv = convertToCanonicalUnit(typeCode, val, asStr(s.unit));
      const recId = asStr(s.uuid) ?? asStr(s.id) ?? asStr(s.source_record_id);
      const device = asStr(s.device) ?? asStr(s.sourceName) ?? ctx.device ?? 'Apple Health';

      out.push({
        type_code: typeCode,
        start_at: startAt,
        end_at: endAt && endAt !== startAt ? endAt : null,
        local_date: localDate,
        value_num: conv.value_num,
        unit: conv.unit,
        original_value: conv.original_value,
        original_unit: conv.original_unit,
        source: 'apple_health',
        source_record_id: recId,
        device,
        confidence: 0.85,
        dedupe_key: buildObservationDedupeKey({
          source: 'apple_health',
          type_code: typeCode,
          source_record_id: recId,
          start_at: startAt,
          end_at: endAt && endAt !== startAt ? endAt : null,
          local_date: localDate,
        }),
        raw_payload: s,
        actor,
        schema_version: 1,
      });
    }

    return out;
  },
};

import {
  asNum,
  asStr,
  buildObservationDedupeKey,
  convertToCanonicalUnit,
  deriveLocalDate,
  normalizeConfidence,
  sanitizeSource,
  type AdapterContext,
  type CanonicalObservationInput,
  type ObservationAdapter,
} from './types';

function normalizeOneGeneric(raw: Record<string, unknown>, ctx: AdapterContext): CanonicalObservationInput | null {
  const typeCode = asStr(raw.type_code);
  if (!typeCode) return null;
  const source = sanitizeSource(asStr(raw.source) ?? 'manual');
  const startAt = asStr(raw.start_at) ?? asStr(raw.start) ?? asStr(raw.recorded_at) ?? ctx.defaultStartAt ?? new Date().toISOString();
  const endAt = asStr(raw.end_at) ?? asStr(raw.end) ?? null;
  const localDate = asStr(raw.local_date) ?? deriveLocalDate(startAt, ctx.defaultLocalDate);
  const rawValNum = asNum(raw.value_num) ?? asNum(raw.value);
  const rawUnit = asStr(raw.unit);
  const conv = convertToCanonicalUnit(typeCode, rawValNum, rawUnit);

  const valueJson =
    raw.value_json && typeof raw.value_json === 'object' && !Array.isArray(raw.value_json)
      ? (raw.value_json as Record<string, unknown>)
      : raw.components && typeof raw.components === 'object' && !Array.isArray(raw.components)
        ? (raw.components as Record<string, unknown>)
        : null;

  const valueText = asStr(raw.value_text) ?? asStr(raw.text_value) ?? asStr(raw.notes) ?? null;
  const valueBool = typeof raw.value_bool === 'boolean' ? raw.value_bool : null;
  const sourceRecordId = asStr(raw.source_record_id) ?? asStr(raw.client_id) ?? null;
  const device = asStr(raw.device) ?? ctx.device ?? null;
  const confidence = normalizeConfidence(
    (raw.confidence as number | string | undefined) ?? undefined,
    source === 'manual' ? 0.5 : 0.85
  );
  const rawFilePath = asStr(raw.raw_file_path) ?? ctx.rawFilePath ?? null;

  return {
    type_code: typeCode,
    start_at: startAt,
    end_at: endAt,
    local_date: localDate,
    value_num: conv.value_num,
    value_json: valueJson,
    value_text: valueText,
    value_bool: valueBool,
    unit: conv.unit,
    original_value: conv.original_value,
    original_unit: conv.original_unit,
    source,
    source_record_id: sourceRecordId,
    device,
    confidence,
    dedupe_key: buildObservationDedupeKey({
      source,
      type_code: typeCode,
      source_record_id: sourceRecordId,
      start_at: startAt,
      end_at: endAt,
      local_date: localDate,
    }),
    raw_payload: (raw.raw_payload as Record<string, unknown> | undefined) ?? raw,
    raw_file_path: rawFilePath,
    metadata:
      raw.metadata && typeof raw.metadata === 'object' && !Array.isArray(raw.metadata)
        ? (raw.metadata as Record<string, unknown>)
        : {},
    actor: ctx.actor ?? (source === 'manual' ? 'rider' : 'host_assistant'),
    schema_version: 1,
  };
}

export const genericAdapter: ObservationAdapter = {
  source: 'generic',
  normalize(payload, ctx) {
    if (Array.isArray(payload.observations)) {
      const out: CanonicalObservationInput[] = [];
      for (const item of payload.observations) {
        if (item && typeof item === 'object') {
          const normalized = normalizeOneGeneric(
            { source: payload.source, device: payload.device, ...(item as Record<string, unknown>) },
            ctx
          );
          if (normalized) out.push(normalized);
        }
      }
      return out;
    }
    const single = normalizeOneGeneric(payload, ctx);
    return single ? [single] : [];
  },
};

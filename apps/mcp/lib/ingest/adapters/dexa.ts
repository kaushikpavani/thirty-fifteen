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

function toKg(val: number | null, unit: string): number | null {
  if (val == null) return null;
  return convertToCanonicalUnit('weight_kg', val, unit).value_num;
}

/**
 * Normalizes a DEXA body composition scan into:
 *  - a structured `dexa_scan` observation with regional breakdown (arms, legs, trunk, BMD, visceral fat)
 *  - canonical scalar `body_fat_pct`, `lean_mass`, and `weight_kg` observations with clinical confidence (1.0)
 */
export const dexaAdapter: ObservationAdapter = {
  source: 'dexa',
  normalize(payload, ctx) {
    const out: CanonicalObservationInput[] = [];
    const source = asStr(payload.source) === 'dexa_upload' ? 'dexa_upload' : 'dexa';
    const device = asStr(payload.device) ?? asStr(payload.scanner) ?? ctx.device ?? 'DEXA Scanner';
    const actor = ctx.actor ?? 'host_assistant';
    const recId = asStr(payload.id) ?? asStr(payload.scan_id) ?? asStr(payload.source_record_id);
    const startAt = asStr(payload.scan_date) ?? asStr(payload.start_at) ?? ctx.defaultStartAt ?? new Date().toISOString();
    const localDate = asStr(payload.local_date) ?? deriveLocalDate(startAt, ctx.defaultLocalDate);
    const massUnit = asStr(payload.mass_unit) ?? asStr(payload.unit) ?? 'kg';
    const rawFilePath = asStr(payload.raw_file_path) ?? ctx.rawFilePath ?? null;

    const totalBodyFatPct = asNum(payload.total_body_fat_pct) ?? asNum(payload.body_fat_pct);
    const totalLeanKg = toKg(asNum(payload.total_lean_mass_kg) ?? asNum(payload.lean_mass_kg) ?? asNum(payload.lean_mass), massUnit);
    const totalFatKg = toKg(asNum(payload.total_fat_mass_kg) ?? asNum(payload.fat_mass_kg), massUnit);
    const totalMassKg = toKg(asNum(payload.total_mass_kg) ?? asNum(payload.weight_kg) ?? asNum(payload.weight), massUnit);
    const bmd = asNum(payload.bone_mineral_density_g_cm2) ?? asNum(payload.bmd);
    const visceralFatG = asNum(payload.visceral_fat_g) ?? asNum(payload.vat_g);

    const rawRegions = (payload.regions && typeof payload.regions === 'object' ? payload.regions : {}) as Record<string, unknown>;
    const normalizeRegion = (r: unknown): Record<string, number> | undefined => {
      if (!r || typeof r !== 'object') return undefined;
      const obj = r as Record<string, unknown>;
      const res: Record<string, number> = {};
      const bf = asNum(obj.fat_pct) ?? asNum(obj.body_fat_pct);
      const lean = toKg(asNum(obj.lean_mass_kg) ?? asNum(obj.lean_mass), massUnit);
      const fat = toKg(asNum(obj.fat_mass_kg) ?? asNum(obj.fat_mass), massUnit);
      const bmdR = asNum(obj.bmd_g_cm2) ?? asNum(obj.bmd);
      if (bf != null) res.fat_pct = roundTo(bf, 2);
      if (lean != null) res.lean_mass_kg = lean;
      if (fat != null) res.fat_mass_kg = fat;
      if (bmdR != null) res.bmd_g_cm2 = roundTo(bmdR, 3);
      return Object.keys(res).length > 0 ? res : undefined;
    };

    const regions: Record<string, Record<string, number>> = {};
    for (const key of ['arms', 'legs', 'trunk', 'android', 'gynoid']) {
      const nr = normalizeRegion(rawRegions[key]);
      if (nr) regions[key] = nr;
    }

    const components: Record<string, unknown> = {};
    if (totalMassKg != null) components.total_mass_kg = totalMassKg;
    if (totalBodyFatPct != null) components.total_body_fat_pct = roundTo(totalBodyFatPct, 2);
    if (totalLeanKg != null) components.total_lean_mass_kg = totalLeanKg;
    if (totalFatKg != null) components.total_fat_mass_kg = totalFatKg;
    if (bmd != null) components.bone_mineral_density_g_cm2 = roundTo(bmd, 3);
    if (visceralFatG != null) components.visceral_fat_g = roundTo(visceralFatG, 1);
    if (Object.keys(regions).length > 0) components.regions = regions;

    out.push({
      type_code: 'dexa_scan',
      start_at: startAt,
      end_at: null,
      local_date: localDate,
      value_num: totalBodyFatPct != null ? roundTo(totalBodyFatPct, 2) : null,
      value_json: components,
      unit: totalBodyFatPct != null ? '%' : null,
      original_value: totalBodyFatPct,
      original_unit: totalBodyFatPct != null ? '%' : null,
      source,
      source_record_id: recId,
      device,
      confidence: 1.0,
      dedupe_key: buildObservationDedupeKey({
        source,
        type_code: 'dexa_scan',
        source_record_id: recId,
        start_at: startAt,
        local_date: localDate,
      }),
      raw_payload: payload,
      raw_file_path: rawFilePath,
      actor,
      schema_version: 1,
    });

    if (totalBodyFatPct != null) {
      out.push({
        type_code: 'body_fat_pct',
        start_at: startAt,
        end_at: null,
        local_date: localDate,
        value_num: roundTo(totalBodyFatPct, 2),
        unit: '%',
        original_value: totalBodyFatPct,
        original_unit: '%',
        source,
        source_record_id: recId,
        device,
        confidence: 1.0,
        dedupe_key: buildObservationDedupeKey({
          source,
          type_code: 'body_fat_pct',
          source_record_id: recId,
          start_at: startAt,
          local_date: localDate,
        }),
        raw_payload: payload,
        raw_file_path: rawFilePath,
        actor,
        schema_version: 1,
      });
    }

    if (totalLeanKg != null) {
      const origLean = asNum(payload.total_lean_mass_kg) ?? asNum(payload.lean_mass_kg) ?? asNum(payload.lean_mass);
      out.push({
        type_code: 'lean_mass',
        start_at: startAt,
        end_at: null,
        local_date: localDate,
        value_num: totalLeanKg,
        unit: 'kg',
        original_value: origLean,
        original_unit: massUnit,
        source,
        source_record_id: recId,
        device,
        confidence: 1.0,
        dedupe_key: buildObservationDedupeKey({
          source,
          type_code: 'lean_mass',
          source_record_id: recId,
          start_at: startAt,
          local_date: localDate,
        }),
        raw_payload: payload,
        raw_file_path: rawFilePath,
        actor,
        schema_version: 1,
      });
    }

    if (totalMassKg != null) {
      const origMass = asNum(payload.total_mass_kg) ?? asNum(payload.weight_kg) ?? asNum(payload.weight);
      out.push({
        type_code: 'weight_kg',
        start_at: startAt,
        end_at: null,
        local_date: localDate,
        value_num: totalMassKg,
        unit: 'kg',
        original_value: origMass,
        original_unit: massUnit,
        source,
        source_record_id: recId,
        device,
        confidence: 1.0,
        dedupe_key: buildObservationDedupeKey({
          source,
          type_code: 'weight_kg',
          source_record_id: recId,
          start_at: startAt,
          local_date: localDate,
        }),
        raw_payload: payload,
        raw_file_path: rawFilePath,
        actor,
        schema_version: 1,
      });
    }

    return out;
  },
};

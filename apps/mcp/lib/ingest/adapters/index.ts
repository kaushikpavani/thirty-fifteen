import { appleHealthAdapter } from './apple_health';
import { dexaAdapter } from './dexa';
import { garminAdapter } from './garmin';
import { genericAdapter } from './generic';
import { manualAdapter } from './manual';
import { ouraAdapter } from './oura';
import { whoopAdapter } from './whoop';
import { sanitizeSource, type AdapterContext, type CanonicalObservationInput, type ObservationAdapter } from './types';

export * from './types';
export {
  appleHealthAdapter,
  dexaAdapter,
  garminAdapter,
  genericAdapter,
  manualAdapter,
  ouraAdapter,
  whoopAdapter,
};

export const OBSERVATION_ADAPTERS: Record<string, ObservationAdapter> = {
  manual: manualAdapter,
  garmin: garminAdapter,
  whoop: whoopAdapter,
  oura: ouraAdapter,
  apple_health: appleHealthAdapter,
  dexa: dexaAdapter,
  dexa_upload: dexaAdapter,
  generic: genericAdapter,
};

/**
 * Routes a source-specific payload (or generic observation payload) through the
 * matching adapter to produce canonical observations ready for persistence.
 */
export function normalizeObservationsForSource(
  source: string | undefined,
  payload: Record<string, unknown>,
  ctx: AdapterContext
): CanonicalObservationInput[] {
  const key = sanitizeSource(source);
  const adapter = OBSERVATION_ADAPTERS[key] ?? genericAdapter;
  const normalized = adapter.normalize({ source: key, ...payload }, ctx);
  // If a source-specific adapter received a generic single-field payload (e.g. { type_code, value }),
  // fall back to genericAdapter so callers never lose data.
  if (normalized.length === 0 && (payload.type_code || Array.isArray(payload.observations))) {
    return genericAdapter.normalize({ source: key, ...payload }, ctx);
  }
  return normalized;
}

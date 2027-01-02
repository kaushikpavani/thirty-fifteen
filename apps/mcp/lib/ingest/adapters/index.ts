import { appleHealthAdapter } from './apple_health';
import { garminAdapter } from './garmin';
import { genericAdapter } from './generic';
import { googleHealthConnectAdapter } from './google_health_connect';
import { manualAdapter } from './manual';
import { ouraAdapter } from './oura';
import { whoopAdapter } from './whoop';
import {
  canonicalizeTypeCode,
  sanitizeSource,
  type AdapterContext,
  type CanonicalObservationInput,
  type ObservationAdapter,
} from './types';

export * from './types';
export {
  appleHealthAdapter,
  garminAdapter,
  genericAdapter,
  googleHealthConnectAdapter,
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
  google_health_connect: googleHealthConnectAdapter,
  health_connect: googleHealthConnectAdapter,
  google_health: googleHealthConnectAdapter,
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
  let normalized = adapter.normalize({ source: key, ...payload }, ctx);
  // If a source-specific adapter received a generic single-field payload (e.g. { type_code, value }),
  // fall back to genericAdapter so callers never lose data.
  if (normalized.length === 0 && (payload.type_code || Array.isArray(payload.observations))) {
    normalized = genericAdapter.normalize({ source: key, ...payload }, ctx);
  }
  return normalized.map((obs) => {
    const canonical = canonicalizeTypeCode(obs.type_code);
    return canonical === obs.type_code ? obs : { ...obs, type_code: canonical };
  });
}

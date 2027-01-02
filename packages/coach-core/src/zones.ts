/**
 * Shared cycling power (% FTP) and heart-rate (% LTHR) zone boundaries.
 * Used by both analytics (metrics.ts) and ride prescriptions (prescription.ts) so zones never drift.
 */
export const POWER_ZONE_BOUNDS = {
  z1Max: 0.55,
  z2Max: 0.75,
  z3Max: 0.90,
  z4Max: 1.05,
  z5Max: 1.20,
  z6Max: 1.50,
} as const;

export const HR_ZONE_BOUNDS = {
  z1Max: 0.81,
  z2Max: 0.89,
  z3Max: 0.93,
  z4Max: 0.99,
} as const;

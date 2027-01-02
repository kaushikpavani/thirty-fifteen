import { describe, expect, it } from 'vitest';
import {
  computeHrZones,
  computePowerZones,
  feetToMeters,
  formatElevation,
  formatSpeed,
  HR_ZONE_BOUNDS,
  kphToMph,
  metersToFeet,
  mphToKph,
  POWER_ZONE_BOUNDS,
} from '../src';

describe('Shared units & zone bounds', () => {
  it('converts elevation and speed accurately in metric and imperial', () => {
    expect(metersToFeet(1000)).toBeCloseTo(3280.84, 2);
    expect(feetToMeters(3280.84)).toBeCloseTo(1000, 2);
    expect(kphToMph(32.18688)).toBeCloseTo(20, 4);
    expect(mphToKph(20)).toBeCloseTo(32.18688, 4);
    expect(formatElevation(500, 'metric')).toBe('+500 m');
    expect(formatElevation(500, 'imperial')).toBe('+1,640 ft');
    expect(formatSpeed(32.18688, 'imperial')).toBe('20.0 mph');
    expect(formatSpeed(32.18688, 'metric')).toBe('32.2 km/h');
  });

  it('uses shared POWER_ZONE_BOUNDS and HR_ZONE_BOUNDS consistently', () => {
    expect(POWER_ZONE_BOUNDS.z1Max).toBe(0.55);
    expect(HR_ZONE_BOUNDS.z2Max).toBe(0.89);
    const pZones = computePowerZones([100, 150, 200, 240, 280, 340, 400], 250);
    expect(pZones).toEqual({ z1: 1, z2: 1, z3: 1, z4: 1, z5: 1, z6: 1, z7: 1 });
    const hZones = computeHrZones([130, 145, 155, 165, 175], 170);
    expect(hZones).toEqual({ z1: 1, z2: 1, z3: 1, z4: 1, z5: 1 });
  });
});

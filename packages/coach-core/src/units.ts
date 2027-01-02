import type { UnitSystem } from './types';

export const METERS_PER_MILE = 1609.344;
export const FT_PER_METER = 3.28084;
export const KPH_PER_MPH = 1.609344;
export const MPS_PER_MPH = 0.44704;
export const KG_PER_LB = 0.45359237;

export function metersToMiles(meters: number): number {
  return meters / METERS_PER_MILE;
}

export function milesToMeters(miles: number): number {
  return miles * METERS_PER_MILE;
}

export function metersToFeet(meters: number): number {
  return meters * FT_PER_METER;
}

export function feetToMeters(feet: number): number {
  return feet / FT_PER_METER;
}

export function kphToMph(kph: number): number {
  return kph / KPH_PER_MPH;
}

export function mphToKph(mph: number): number {
  return mph * KPH_PER_MPH;
}

export function formatElevation(meters: number | null | undefined, unit: UnitSystem = 'imperial'): string {
  if (meters == null || !Number.isFinite(meters) || meters <= 0) return '—';
  if (unit === 'metric') return `+${Math.round(meters).toLocaleString('en-US')} m`;
  return `+${Math.round(meters * FT_PER_METER).toLocaleString('en-US')} ft`;
}

export function formatSpeed(kph: number | null | undefined, unit: UnitSystem = 'imperial'): string {
  if (kph == null || !Number.isFinite(kph) || kph <= 0) return '—';
  if (unit === 'metric') return `${(Math.round(kph * 10) / 10).toFixed(1)} km/h`;
  return `${(Math.round((kph / KPH_PER_MPH) * 10) / 10).toFixed(1)} mph`;
}

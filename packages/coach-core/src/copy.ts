import type { LoadMethod, UnitSystem } from './types';

export const METERS_PER_MILE = 1609.344;
export const KG_PER_LB = 0.45359237;

export function metersToUnit(meters: number, unit: UnitSystem): { value: number; label: string } {
  if (unit === 'imperial') {
    return { value: round1(meters / METERS_PER_MILE), label: 'mi' };
  }
  return { value: round1(meters / 1000), label: 'km' };
}

export function kgToUnit(kg: number, unit: UnitSystem): { value: number; label: string } {
  if (unit === 'imperial') {
    return { value: round1(kg / KG_PER_LB), label: 'lb' };
  }
  return { value: round1(kg), label: 'kg' };
}

export function formatDistance(meters: number | null | undefined, unit: UnitSystem): string {
  if (meters == null || !Number.isFinite(meters)) return '—';
  const converted = metersToUnit(meters, unit);
  return `${converted.value} ${converted.label}`;
}

export function formatWeight(kg: number | null | undefined, unit: UnitSystem): string {
  if (kg == null || !Number.isFinite(kg)) return '—';
  const converted = kgToUnit(kg, unit);
  return `${converted.value} ${converted.label}`;
}

export function formatDurationHuman(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0m';
  const totalMin = Math.round(seconds / 60);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

export function formatWeeklyHoursCopy(avgSecondsPerWeek: number, weeks: number, consistency: string): string {
  const hours = round1(avgSecondsPerWeek / 3600);
  const consistencyPhrase =
    consistency === 'consistent'
      ? 'pretty consistent'
      : consistency === 'moderate'
        ? 'moderately steady'
        : consistency === 'variable'
          ? 'fairly variable week to week'
          : 'just getting started';
  return `About ${hours} hours a week for the last ${weeks} weeks, ${consistencyPhrase}.`;
}

export function missingPowerCopy(availableFallbacks: string[]): string {
  const labels: Record<string, string> = {
    duration_s: 'ride time',
    distance_m: 'distance',
    avg_hr_bpm: 'heart rate',
    avg_speed_mps: 'speed',
    rpe: 'perceived effort',
    session_rpe_load: 'effort load',
  };
  const nice = availableFallbacks
    .map((f) => labels[f] ?? f)
    .filter((v, i, a) => a.indexOf(v) === i);
  const fallbackList = nice.length > 0 ? nice.join(', ') : 'ride time and distance';
  return (
    `I don't have any power data from your rides yet. A power meter or smart trainer would unlock FTP and power trends. ` +
    `Meanwhile, I can show you ${fallbackList} from the data you already have.`
  );
}

export function partialCoverageCopy(withMetric: number, total: number, metricLabel: string): string {
  return `Only ${withMetric} of ${total} matching rides have ${metricLabel} data. State that coverage clearly so missing rides aren't mistaken for zero.`;
}

export function loadMethodLabel(method: LoadMethod): string {
  switch (method) {
    case 'tss':
      return 'Power TSS';
    case 'hrtss':
      return 'Heart-rate load (hrTSS)';
    case 'trimp':
      return 'Heart-rate load (TRIMP)';
    case 'srpe':
      return 'Effort-based load (session RPE)';
    case 'none':
      return 'Time & distance (no intensity sensor)';
  }
}

export function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

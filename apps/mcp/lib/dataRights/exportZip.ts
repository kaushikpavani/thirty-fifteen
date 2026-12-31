import { zipSync, strToU8 } from 'fflate';
import { BRAND } from '@pedalcrew/coach-core';

export interface ExportBundleInput {
  profile: Record<string, unknown> | null;
  activities: Record<string, unknown>[];
  power_curve: Record<string, unknown>[];
  measurements: Record<string, unknown>[];
  goals: Record<string, unknown>[];
  events: Record<string, unknown>[];
  training_plans: Record<string, unknown>[];
  plan_days: Record<string, unknown>[];
}

function escapeCsvCell(val: unknown): string {
  if (val === null || val === undefined) return '';
  const s = typeof val === 'object' ? JSON.stringify(val) : String(val);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function toCsv(rows: Record<string, unknown>[]): string {
  if (rows.length === 0) return '';
  const headers = Array.from(new Set(rows.flatMap((r) => Object.keys(r))));
  const lines = [headers.join(',')];
  for (const r of rows) {
    lines.push(headers.map((h) => escapeCsvCell(r[h])).join(','));
  }
  return lines.join('\n') + '\n';
}

/**
 * Builds an owner-only ZIP archive containing JSON + CSV exports of all Pedal Crew data + README.
 */
export function buildUserExportZip(bundle: ExportBundleInput): Uint8Array {
  const readme = [
    `# ${BRAND.name} Data Export`,
    '',
    `Exported: ${new Date().toISOString()}`,
    `Support: ${BRAND.supportEmail}`,
    '',
    'Files included:',
    '- data.json: Complete structured JSON export of your profile, activities, power curves, measurements, goals, events, and training plans.',
    '- activities.csv, power_curve.csv, measurements.csv, goals.csv, events.csv, plan_days.csv: Spreadsheet-ready CSV tables.',
    '',
    'Note: Raw inbound email bodies are never stored by Pedal Crew and therefore are not present in this archive.',
  ].join('\n');

  const files: Record<string, Uint8Array> = {
    'README.txt': strToU8(readme),
    'data.json': strToU8(JSON.stringify(bundle, null, 2)),
    'activities.csv': strToU8(toCsv(bundle.activities)),
    'power_curve.csv': strToU8(toCsv(bundle.power_curve)),
    'measurements.csv': strToU8(toCsv(bundle.measurements)),
    'goals.csv': strToU8(toCsv(bundle.goals)),
    'events.csv': strToU8(toCsv(bundle.events)),
    'plan_days.csv': strToU8(toCsv(bundle.plan_days)),
  };

  return zipSync(files, { level: 6 });
}

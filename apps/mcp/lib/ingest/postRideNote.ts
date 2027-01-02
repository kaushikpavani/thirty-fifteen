import {
  evaluatePrescriptionAdherence,
  formatDistance,
  formatDurationHuman,
  type ActivityRecord,
  type GoalRecord,
  type PlanDay,
  type AdherenceStatus,
  type RidePrescription,
  type RiderProfile,
} from '@pedalcrew/coach-core';

export interface PostRideNote {
  headline: string;
  stats_line: string;
  goal_impact: string;
  fuel_recovery: string;
  next_up?: string;
  adherence_status?: AdherenceStatus;
  adherence_line?: string;
  adherence_detail?: Record<string, unknown>;
  plain_text: string;
}

/**
 * Builds a concise, coach-voiced, model-readable post-ride note.
 * Strictly follows the no-nag rule: ONLY mentions metrics that exist; NEVER comments on missing sensors.
 */
export function buildPostRideNote(
  activity: ActivityRecord,
  profile: Pick<RiderProfile, 'unit_system' | 'age_range' | 'sex' | 'weekly_hours_target'>,
  activeGoals: GoalRecord[] = [],
  nextDayPlan: PlanDay | null = null,
  prescription: RidePrescription | null = null
): PostRideNote {
  const unit = profile.unit_system === 'metric' ? 'metric' : 'imperial';
  const durationStr = formatDurationHuman(activity.duration_s);
  const parts: string[] = [durationStr];

  if (activity.distance_m && activity.distance_m > 0) {
    parts.push(formatDistance(activity.distance_m, unit));
  }
  if (activity.elevation_gain_m && activity.elevation_gain_m > 0) {
    const elevStr =
      unit === 'metric'
        ? `${Math.round(activity.elevation_gain_m)} m climbing`
        : `${Math.round(activity.elevation_gain_m * 3.28084)} ft climbing`;
    parts.push(elevStr);
  }
  if (activity.avg_power_w && activity.avg_power_w > 0) {
    const npPart = activity.np_w && activity.np_w > 0 ? ` (NP ${Math.round(activity.np_w)} W)` : '';
    parts.push(`${Math.round(activity.avg_power_w)} W avg${npPart}`);
  }
  if (activity.avg_hr_bpm && activity.avg_hr_bpm > 0) {
    const maxPart = activity.max_hr_bpm && activity.max_hr_bpm > 0 ? ` / ${Math.round(activity.max_hr_bpm)} max` : '';
    parts.push(`${Math.round(activity.avg_hr_bpm)} bpm avg${maxPart}`);
  }
  if (activity.primary_load != null && activity.primary_load > 0) {
    const methodLabel =
      activity.load_method === 'tss'
        ? 'TSS'
        : activity.load_method === 'hrtss'
          ? 'hrTSS'
          : activity.load_method === 'trimp'
            ? 'TRIMP'
            : 'load';
    parts.push(`${Math.round(activity.primary_load)} ${methodLabel}`);
  }

  const statsLine = parts.join(' · ');
  const headline = `${activity.title || 'Ride'} (${activity.local_date})`;

  const hours = activity.duration_s / 3600;
  const primaryGoal = activeGoals.find((g) => g.status === 'active') ?? activeGoals[0] ?? null;
  let goalImpact: string;
  if (primaryGoal) {
    if (hours >= 2) {
      goalImpact = `Solid endurance deposit toward ${primaryGoal.title} — time in the saddle like this builds the aerobic durability you need.`;
    } else if (activity.if_ratio && activity.if_ratio >= 0.85) {
      goalImpact = `Strong quality work toward ${primaryGoal.title} — that intensity sharpens top-end fitness.`;
    } else {
      goalImpact = `Good consistency toward ${primaryGoal.title} — every ride stacks the week’s aerobic base.`;
    }
  } else {
    goalImpact =
      hours >= 2
        ? 'Solid long aerobic ride — great durability work.'
        : 'Nice work banking another ride in the legs.';
  }

  const isBigRide = hours >= 2 || (activity.primary_load != null && activity.primary_load >= 110);
  const carbsNote = isBigRide
    ? 'Refuel within 45 min with ~1 g/kg carbs plus 25–35 g protein, and keep fluids + electrolytes coming this evening.'
    : 'Get 25–30 g protein with a balanced meal and top up fluids.';
  const extraCues: string[] = [];
  if (profile.age_range === '50_59' || profile.age_range === '60_plus') {
    extraCues.push('Prioritize sleep tonight and keep tomorrow easy if your legs feel heavy.');
  }
  if (profile.sex === 'female' && isBigRide) {
    extraCues.push('Include an iron-rich food with vitamin C at dinner to support recovery.');
  }
  const fuelRecovery = [carbsNote, ...extraCues].join(' ');

  const nextUp = nextDayPlan
    ? `Tomorrow on the plan: ${nextDayPlan.workout_title} (${nextDayPlan.target_duration_min} min).${nextDayPlan.workout_type === 'rest' ? ' Enjoy the recovery day.' : ''}`
    : undefined;

  const adherence = prescription ? evaluatePrescriptionAdherence(activity, prescription, unit) : null;

  const plainLines = [
    `${headline}: ${statsLine}.`,
    ...(adherence ? [adherence.line] : []),
    goalImpact,
    `Fuel & recovery: ${fuelRecovery}`,
    ...(nextUp ? [nextUp] : []),
  ];

  return {
    headline,
    stats_line: statsLine,
    goal_impact: goalImpact,
    fuel_recovery: fuelRecovery,
    next_up: nextUp,
    ...(adherence
      ? {
          adherence_status: adherence.status,
          adherence_line: adherence.line,
          adherence_detail: adherence.detail,
        }
      : {}),
    plain_text: plainLines.join('\n'),
  };
}

export function buildPostRideEmailContent(note: PostRideNote): { subject: string; text: string; html: string } {
  const subject = `Post-ride note: ${note.headline}`;
  const text = [
    note.headline,
    note.stats_line,
    ...(note.adherence_line ? ['', note.adherence_line] : []),
    '',
    note.goal_impact,
    '',
    `Fuel & recovery: ${note.fuel_recovery}`,
    ...(note.next_up ? ['', note.next_up] : []),
    '',
    'Reply to this email anytime to log how your legs felt or adjust tomorrow’s ride.',
    '— Pedal Crew Coach',
  ].join('\n');

  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  const html = `<!doctype html>
<html><body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#0b1117;color:#f1f5f9;padding:24px;">
  <div style="max-width:560px;margin:0 auto;background:#131c26;border:1px solid #243242;border-radius:14px;padding:24px;">
    <p style="margin:0 0 6px;font-size:12px;letter-spacing:0.12em;text-transform:uppercase;color:#00f19f;font-weight:700;">Pedal Crew · Post-ride note</p>
    <h1 style="margin:0 0 8px;font-size:20px;color:#ffffff;">${esc(note.headline)}</h1>
    <p style="margin:0 0 16px;font-size:14px;color:#cbd5e1;font-weight:600;">${esc(note.stats_line)}</p>
    <p style="margin:0 0 14px;font-size:15px;line-height:1.5;color:#e2e8f0;">${esc(note.goal_impact)}</p>
    <div style="background:#0b1117;border:1px solid #243242;border-radius:10px;padding:14px;margin-bottom:14px;">
      <p style="margin:0 0 4px;font-size:12px;text-transform:uppercase;letter-spacing:0.08em;color:#94a3b8;font-weight:700;">Fuel &amp; recovery</p>
      <p style="margin:0;font-size:14px;line-height:1.5;color:#e2e8f0;">${esc(note.fuel_recovery)}</p>
    </div>
    ${note.next_up ? `<p style="margin:0 0 16px;font-size:14px;color:#cbd5e1;">${esc(note.next_up)}</p>` : ''}
    <p style="margin:0;font-size:12px;color:#64748b;">Reply to this email anytime to note how your legs felt or adjust tomorrow’s ride.</p>
  </div>
</body></html>`;

  return { subject, text, html };
}

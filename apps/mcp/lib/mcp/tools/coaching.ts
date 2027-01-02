import {
  addCalendarDays,
  applyPlanAdjustment,
  resolveMaxHrBpm,
  riderLocalDate,
  applyReadinessToPlanDay,
  computeDailyReadiness,
  detectGoalConflicts,
  executeQueryData,
  formatDistance,
  formatDurationHuman,
  formatRelativeDayLabel,
  generateWeeklyPlan,
  getDayTypeFuelCue,
  isoWeekStart,
  loadMethodLabel,
  revertReadinessAdjustment,
  weeklyRampCapPct,
  type PlanAdjustReason,
  type PlanDayOperation,
  type QueryDataInput,
} from '@pedalcrew/coach-core';
import { buildDailyBriefNeedsSigninNote } from '../accountSetup';
import { evolveRiderProfile } from '../profileFields';
import type { PedalCrewStore } from '../store';
import { runGetOnboarding } from './onboarding';
import { loadRecentAdherence, runGetRideBrief } from './ridesOut';
import { addDaysIso, todayIsoInTz, type ToolOutput } from './shared';

export async function runGetTodayBrief(store: PedalCrewStore, input: { date?: string }): Promise<ToolOutput> {
  const [rawProfile, activities, rawGoals, events] = await Promise.all([
    store.getProfile(),
    store.listActivities(30),
    store.listGoals(),
    store.listEvents(),
  ]);
  const riderToday = todayIsoInTz(rawProfile.timezone);
  const requestedDate = input.date ?? riderToday;
  const isRiderToday = requestedDate === riderToday;

  const evolution = rawProfile.onboarding_completed_at
    ? await evolveRiderProfile(store, {
        surface: 'today_brief',
        riderToday,
        includeWhatsNew: isRiderToday,
        includeQuestion: isRiderToday,
        profile: rawProfile,
        goals: rawGoals,
        events,
        activities,
      })
    : null;
  const profile = evolution?.profile ?? rawProfile;
  const goals = evolution?.goals ?? rawGoals;
  const weekStart = isoWeekStart(requestedDate);
  const [existingPlan, picks, primaryObservations, dailyLoad] = await Promise.all([
    store.getTrainingPlan(weekStart),
    store.listRideOptionPicks({ fromDate: requestedDate, limit: 15 }),
    isRiderToday ? store.listObservations({ primaryOnly: true, limit: 350 }) : Promise.resolve([]),
    isRiderToday ? store.listDailyLoad() : Promise.resolve([]),
  ]);

  let plan = existingPlan;
  if (!plan || !plan.days || plan.days.length === 0) {
    const recentAdherence = await loadRecentAdherence(store);
    plan = await store.saveTrainingPlan(
      generateWeeklyPlan(profile, weekStart, events, false, { recentActivities: activities, recentAdherence, goals })
    );
  }
  let todayPlan = plan.days.find((d) => d.local_date === requestedDate) ?? plan.days[0];

  // Daily body check ("readiness") from wearables + subjective feel (only for rider's today, silent if no signals)
  let todayReadiness = isRiderToday
    ? computeDailyReadiness({
        userId: store.userId,
        localDate: requestedDate,
        observations: primaryObservations,
        todayPlan,
        dailyLoad,
      })
    : null;

  if (todayReadiness && todayPlan && isRiderToday) {
    if (todayPlan.readiness_adjustment?.kept_original) {
      todayReadiness = {
        ...todayReadiness,
        adjustment_applied: false,
        rider_kept_original: true,
      };
    } else if (todayPlan.readiness_adjustment?.applied) {
      todayReadiness = {
        ...todayReadiness,
        adjustment_applied: true,
        rider_kept_original: false,
      };
    } else {
      const adjRes = applyReadinessToPlanDay(todayPlan, todayReadiness, profile, activities);
      if (adjRes.adjusted) {
        plan = {
          ...plan,
          days: plan.days.map((d) => (d.local_date === todayPlan!.local_date ? adjRes.day : d)),
        };
        plan = await store.saveTrainingPlan(plan);
        todayPlan = plan.days.find((d) => d.local_date === requestedDate) ?? adjRes.day;
        todayReadiness = {
          ...todayReadiness,
          adjustment_applied: true,
          rider_kept_original: false,
        };
      }
    }
    await store.upsertDailyReadiness(todayReadiness);
  }

  // If the rider asked about tomorrow or a future date that has a key ride, route straight to the Pre-Ride Briefing!
  if (requestedDate > riderToday) {
    const hasPick = picks.some((p) => p.plan_date === requestedDate);
    const hasEvent = events.some((e) => e.status === 'planned' && e.event_date === requestedDate);
    const isKeyDay =
      hasPick ||
      hasEvent ||
      todayPlan?.workout_type === 'long' ||
      todayPlan?.workout_type === 'event' ||
      (todayPlan?.target_duration_min ?? 0) >= 105;
    if (isKeyDay) {
      return runGetRideBrief(store, { date: requestedDate });
    }
  }

  // Only stamp last_brief_viewed_at when viewing TODAY's brief — viewing tomorrow/future dates never suppresses today's or tomorrow's email!
  if (isRiderToday) {
    await store.stampBriefViewed();
  }

  const dayLabels = formatRelativeDayLabel(requestedDate, riderToday);
  const fuelCue = getDayTypeFuelCue(todayPlan?.fuel_day_type ?? 'easy', profile.weight_kg, profile.sex);
  const maxHrInfo = resolveMaxHrBpm(profile);
  const rampCapPct = weeklyRampCapPct(profile.age_range);

  const yesterdayIso = addCalendarDays(requestedDate, -1);
  const yesterdayActivities = activities.filter((a) => a.local_date === yesterdayIso);
  const recentRideHeading = isRiderToday ? 'Yesterday' : `Recent ride (${yesterdayIso})`;
  const activeGoals = goals.filter((g) => g.status === 'active');
  if (!profile.onboarding_completed_at && activeGoals.length === 0 && activities.length === 0) {
    // Brand-new rider: keep showing the Welcome card, but make the result readable when no card is
    // on screen (e.g. a scheduled routine) by including a starter brief from default settings.
    const welcome = await runGetOnboarding(store, { step: 'welcome' });
    const starterPlan = plan.days.find((d) => d.local_date === requestedDate) ?? plan.days[0];
    return {
      ...welcome,
      relaySummary: true,
      text: [
        'Setup isn’t finished yet. Show the Welcome card, or if no card is visible, share this starter brief and invite the rider to finish Quick Setup (get_onboarding step "questions").',
        `${dayLabels.day_label} (${requestedDate}): ${starterPlan?.workout_title ?? 'Easy Ride'} (${starterPlan?.target_duration_min ?? 0} min)`,
        `Fuel & sleep: ${fuelCue.summary} ${fuelCue.sleep_cue}`,
      ].join('\n'),
      structuredContent: {
        ...welcome.structuredContent,
        date: requestedDate,
      rider_today: riderToday,
      day_label: dayLabels.day_label,
      session_heading: dayLabels.session_heading,
      recent_ride_heading: recentRideHeading,
        planned_session: starterPlan ?? null,
        fuel_cue: fuelCue,
        setup_pending: true,
      },
    };
  }

  const yesterdayText =
    yesterdayActivities.length > 0
      ? yesterdayActivities
          .map(
            (a) =>
              `${a.title ?? 'Ride'} (${formatDurationHuman(a.duration_s)}${a.distance_m ? `, ${formatDistance(a.distance_m, profile.unit_system)}` : ''}${a.has_power && a.avg_power_w ? `, ${a.avg_power_w} W` : ''})`
          )
          .join('; ')
      : 'Rest / no ride logged yesterday.';

  const accountStatuses = await store.listRideAccountStatuses();
  const accountSigninNote = buildDailyBriefNeedsSigninNote(accountStatuses);

  const whatsNew = evolution?.whats_new ?? null;
  const profileQuestion = evolution?.profile_question ?? null;

  const text = [
    ...(whatsNew ? [whatsNew.line] : []),
    ...(todayReadiness ? [`Body check: ${todayReadiness.headline}${todayReadiness.adjustment_applied ? ' (Say "keep the original" anytime to restore your planned session.)' : ''}`] : []),
    `${dayLabels.day_label} (${requestedDate}): ${todayPlan?.workout_title ?? 'Easy Ride'} (${todayPlan?.target_duration_min ?? 0} min)`,
    `Fuel & sleep: ${fuelCue.summary} ${fuelCue.sleep_cue}`,
    `${recentRideHeading}: ${yesterdayText}`,
    activeGoals.length > 0
      ? `Active goals: ${activeGoals.map((g) => `${g.title} (P${g.priority})`).join(', ')}`
      : 'No active goals set yet — use set_goal anytime.',
    ...(accountSigninNote ? [accountSigninNote] : []),
    ...(profileQuestion
      ? [
          `Quick question (${profileQuestion.why}): ${profileQuestion.prompt} Options: ${profileQuestion.options.map((o) => o.label).join(' · ')} (or Skip).`,
        ]
      : []),
  ].join('\n');

  return {
    view: 'today-brief',
    relaySummary: true,
    cardText: 'Here is today’s brief. Tell me if anything changed, like how you feel or your plans.',
    text,
    structuredContent: {
      date: requestedDate,
      rider_today: riderToday,
      day_label: dayLabels.day_label,
      session_heading: dayLabels.session_heading,
      recent_ride_heading: recentRideHeading,
      planned_session: todayPlan ?? null,
      ...(todayReadiness ? { readiness: todayReadiness } : {}),
      fuel_cue: fuelCue,
      max_hr_info: maxHrInfo,
      weekly_ramp_cap_pct: rampCapPct,
      yesterday_activities: yesterdayActivities,
      active_goals: activeGoals,
      brief_viewed_stamped: isRiderToday,
      setup_version: profile.setup_version ?? null,
      ...(whatsNew ? { whats_new: whatsNew } : {}),
      ...(profileQuestion ? { profile_question: profileQuestion } : {}),
      ...(accountSigninNote ? { account_signin_note: accountSigninNote } : {}),
    },
  };
}

// 2. get_progress
export async function runGetProgress(
  store: PedalCrewStore,
  input: { scope?: 'goals' | 'readiness' | 'conflicts' | 'latest_activity'; window_days?: number }
): Promise<ToolOutput> {
  const [profile, activities, goals] = await Promise.all([
    store.getProfile(),
    store.listActivities(120),
    store.listGoals(),
  ]);
  const scope = input.scope ?? 'goals';
  const windowDays = input.window_days ?? 28;
  const conflicts = detectGoalConflicts(goals);

  const cutoff = riderLocalDate(profile.timezone, -windowDays);
  const recent = activities.filter((a) => a.local_date >= cutoff && a.is_primary !== false);
  const totalSec = recent.reduce((s, a) => s + a.duration_s, 0);
  const totalDist = recent.reduce((s, a) => s + (a.distance_m ?? 0), 0);
  const poweredCount = recent.filter((a) => a.has_power).length;
  const primaryMethod = recent.find((a) => a.load_method !== 'none')?.load_method ?? 'none';

  if (scope === 'conflicts') {
    const text =
      conflicts.length > 0
        ? conflicts.map((c) => `[${c.severity.toUpperCase()}] ${c.message} Recommendation: ${c.recommendation}`).join('\n')
        : 'No conflicts detected across your active goals.';
    return {
      view: 'goal-conflict',
      relaySummary: true,
      cardText:
        conflicts.length > 0
          ? 'Your goals have a conflict, shown on the card. Want to adjust one of them?'
          : 'No conflicts between your active goals. Want to review or change a goal?',
      text,
      structuredContent: { scope, conflicts, active_goals: goals.filter((g) => g.status === 'active') },
    };
  }

  if (scope === 'latest_activity') {
    const latest = activities[0] ?? null;
    const text = latest
      ? `Latest ride (${latest.local_date}): ${latest.title ?? 'Ride'} — ${formatDurationHuman(latest.duration_s)}, ${formatDistance(latest.distance_m, profile.unit_system)}, load method: ${loadMethodLabel(latest.load_method)}.`
      : 'No activities logged yet.';
    return {
      view: 'activity-logged',
      relaySummary: true,
      cardText: latest
        ? 'Here is your latest ride. Want to add notes or log another?'
        : 'No rides logged yet. Tell me about a recent ride and I’ll log it.',
      text,
      structuredContent: { scope, latest_activity: latest },
    };
  }

  const text = [
    `Last ${windowDays} days: ${recent.length} rides, ${formatDurationHuman(totalSec)}, ${formatDistance(totalDist, profile.unit_system)}.`,
    `Load tracking: ${loadMethodLabel(primaryMethod)} (power on ${poweredCount} of ${recent.length} rides).`,
    goals.length > 0 ? `Goals (${goals.length}): ${goals.map((g) => g.title).join(', ')}.` : 'No goals set yet.',
    conflicts.length > 0 ? `Note: ${conflicts[0].message}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  return {
    view: conflicts.length > 0 && scope === 'goals' ? 'goal-dashboard' : 'goal-dashboard',
    relaySummary: true,
    cardText: 'Here is your progress. Want to dig into a goal or a specific metric?',
    text,
    structuredContent: {
      scope,
      window_days: windowDays,
      ride_count: recent.length,
      total_duration_s: totalSec,
      total_distance_m: totalDist,
      load_method: primaryMethod,
      coverage: {
        matched_records: recent.length,
        records_with_metric: poweredCount,
        coverage_pct: recent.length > 0 ? Math.round((poweredCount / recent.length) * 100) : 0,
      },
      goals,
      conflicts,
    },
  };
}

// 3. query_data
export async function runQueryData(store: PedalCrewStore, input: QueryDataInput): Promise<ToolOutput> {
  const [profile, activities, powerCurve, measurements, goals, events, dailyLoad] = await Promise.all([
    store.getProfile(),
    store.listActivities(1000),
    store.listPowerCurve(),
    store.listMeasurements(1000),
    store.listGoals(),
    store.listEvents(),
    store.listDailyLoad(),
  ]);

  const nowDate = todayIsoInTz(profile.timezone);
  const result = executeQueryData(
    input,
    {
      activities,
      power_curve: powerCurve,
      measurements,
      goals,
      events,
      daily_load: dailyLoad,
    },
    { nowDate, unitSystem: profile.unit_system }
  );

  let text: string;
  if (result.status === 'no_data') {
    text = result.coach_hint ?? 'No matching data found for this query.';
  } else {
    const summaryPairs = Object.entries(result.summary)
      .map(([k, v]) => `${k}: ${v ?? 'n/a'}`)
      .join(', ');
    text = [
      `Query (${input.entity}) status: ${result.status}. ${summaryPairs}`,
      result.bucket_stats
        ? `Buckets: ${result.bucket_stats.non_empty_buckets}/${result.bucket_stats.bucket_count} non-empty, avg/bucket=${result.bucket_stats.avg_per_bucket}, consistency=${result.bucket_stats.consistency}, trend=${result.bucket_stats.trend}.`
        : '',
      result.coach_hint ?? '',
    ]
      .filter(Boolean)
      .join('\n');
  }

  return {
    view: input.group_by && input.group_by !== 'none' ? 'metric-trends' : undefined,
    relaySummary: true,
    cardText:
      result.status === 'no_data'
        ? text
        : 'Here is the trend chart. Want a different range, metric, or grouping?',
    text,
    structuredContent: result as unknown as Record<string, unknown>,
  };
}

// 4. get_plan
export async function runGetPlan(store: PedalCrewStore, input: { week?: string }): Promise<ToolOutput> {
  const [profile, events] = await Promise.all([store.getProfile(), store.listEvents()]);
  const today = todayIsoInTz(profile.timezone);
  let targetDate = today;
  if (input.week === 'next') {
    const d = new Date(`${today}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 7);
    targetDate = d.toISOString().slice(0, 10);
  } else if (input.week && /^\d{4}-\d{2}-\d{2}$/.test(input.week)) {
    targetDate = input.week;
  }
  const weekStart = isoWeekStart(targetDate);
  let plan = await store.getTrainingPlan(weekStart);
  if (!plan || !plan.days || plan.days.length === 0) {
    plan = await store.saveTrainingPlan(generateWeeklyPlan(profile, weekStart, events, false, { goals: await store.listGoals() }));
  }
  const lines = [
    `Week of ${plan.week_start}: ${plan.summary}`,
    ...plan.days.map((d) => `- ${d.local_date}: ${d.workout_title} (${d.target_duration_min}m${d.prescription ? `, how: ${d.prescription.headline}` : ''}, fuel: ${d.fuel_day_type})`),
  ];
  return {
    view: 'week-plan',
    relaySummary: true,
    cardSummary: `this week's plan (${plan.target_hours} h, week of ${plan.week_start})`,
    text: lines.join('\n'),
    structuredContent: { ...(plan as unknown as Record<string, unknown>), today },
  };
}

// 5. set_profile

export async function runSetGoal(
  store: PedalCrewStore,
  input: {
    goal_id?: string;
    action?: 'upsert' | 'pause' | 'archive';
    title: string;
    measure: string;
    measure_params?: Record<string, unknown>;
    baseline?: number;
    target?: number;
    deadline?: string;
    priority?: number;
    why?: string;
    client_id?: string;
  }
): Promise<ToolOutput> {
  const cached = await store.getIdempotent<ToolOutput>('set_goal', input.client_id);
  if (cached) return cached;

  const status = input.action === 'pause' ? 'paused' : input.action === 'archive' ? 'archived' : 'active';
  const saved = await store.upsertGoal({
    id: input.goal_id,
    title: input.title,
    measure: input.measure,
    measure_params: input.measure_params ?? {},
    baseline: input.baseline ?? null,
    target: input.target ?? null,
    deadline: input.deadline ?? null,
    priority: input.priority ?? 2,
    why: input.why ?? null,
    status,
  });

  const allGoals = await store.listGoals();
  const conflicts = detectGoalConflicts(allGoals);
  const out: ToolOutput = {
    view: conflicts.length > 0 ? 'goal-conflict' : 'goal-dashboard',
    cardText:
      conflicts.length > 0
        ? 'Goal saved, but it conflicts with another goal (see the card). Want to adjust either one?'
        : 'Goal saved. Looks right, or tell me what to change.',
    text: `Saved goal "${saved.title}" (priority ${saved.priority}, status ${saved.status}).${conflicts.length > 0 ? ` Conflict note: ${conflicts[0].message} ${conflicts[0].recommendation}` : ''}`,
    structuredContent: { goal: saved, goals: allGoals, conflicts },
  };
  await store.recordAuditEvent({
    event_type: 'goal_saved',
    source: 'mcp',
    actor: 'rider',
    tool_name: 'set_goal',
    entity_type: 'goals',
    entity_id: saved.id,
    detail: { title: saved.title, measure: saved.measure, priority: saved.priority, status: saved.status },
  });
  await store.saveIdempotent('set_goal', input.client_id, out);
  return out;
}

// 8. adjust_plan
export async function runAdjustPlan(
  store: PedalCrewStore,
  input: {
    week?: string;
    reason?: PlanAdjustReason | 'keep_original';
    changes?: PlanDayOperation[] | string;
    intent?: string;
    note?: string;
    move_day?: { from: string; to: string };
    client_id?: string;
  }
): Promise<ToolOutput> {
  const cached = await store.getIdempotent<ToolOutput>('adjust_plan', input.client_id);
  if (cached) return cached;

  const [profile, events, goals] = await Promise.all([store.getProfile(), store.listEvents(), store.listGoals()]);
  const today = todayIsoInTz(profile.timezone);
  let targetDate = today;
  if (input.week === 'next') {
    targetDate = addDaysIso(today, 7);
  } else if (input.week && /^\d{4}-\d{2}-\d{2}$/.test(input.week)) {
    targetDate = input.week;
  }
  const weekStart = isoWeekStart(targetDate);
  const plan = (await store.getTrainingPlan(weekStart)) ?? generateWeeklyPlan(profile, weekStart, events, false, { goals });

  let structuredOps: PlanDayOperation[] | undefined = Array.isArray(input.changes) ? input.changes : undefined;
  if (!structuredOps && input.move_day) {
    structuredOps = [{ date: input.move_day.from, action: 'swap', to_date: input.move_day.to }];
  }
  const legacyText = typeof input.changes === 'string' ? input.changes : undefined;
  const intent = input.intent ?? legacyText;
  const note = input.note ?? legacyText;

  // Reversible readiness adjustment: restore exact original workout for targetDate
  const wantsKeepOriginal =
    input.reason === 'keep_original' ||
    (typeof input.intent === 'string' && /\bkeep\s+(the\s+)?original\b/i.test(input.intent));
  if (wantsKeepOriginal) {
    const dayIdx = plan.days.findIndex((d) => d.local_date === targetDate);
    if (dayIdx >= 0 && plan.days[dayIdx].readiness_adjustment?.applied) {
      const { day: restoredDay } = revertReadinessAdjustment(plan.days[dayIdx]);
      const nextPlan = {
        ...plan,
        days: plan.days.map((d, idx) => (idx === dayIdx ? restoredDay : d)),
      };
      const savedPlan = await store.saveTrainingPlan(nextPlan);
      const existingReady = await store.getDailyReadiness(targetDate);
      if (existingReady) {
        await store.upsertDailyReadiness({
          ...existingReady,
          primary_source: existingReady.primary_source ?? 'manual',
          adjustment_applied: false,
          rider_kept_original: true,
        });
      }
      const out: ToolOutput = {
        view: 'week-plan',
        relaySummary: true,
        cardSummary: `restored original workout for ${targetDate}: ${restoredDay.workout_title} (${restoredDay.target_duration_min} min)`,
        cardText: 'Restored your original workout for today.',
        text: `Restored original workout for ${targetDate}: ${restoredDay.workout_title} (${restoredDay.target_duration_min} min, fuel: ${restoredDay.fuel_day_type}).`,
        structuredContent: {
          plan: savedPlan,
          today,
          restored_original: true,
          changed_days: [targetDate],
          change_summary: `Restored ${restoredDay.workout_title} (${restoredDay.target_duration_min} min) on ${targetDate}.`,
        },
      };
      await store.saveIdempotent('adjust_plan', input.client_id, out);
      return out;
    }
  }

  const res = applyPlanAdjustment(plan, {
    reason: input.reason === 'keep_original' ? 'schedule' : input.reason,
    changes: structuredOps,
    intent,
    note,
    today,
    goals,
  });

  if (!res.ok) {
    const altText = res.alternatives.length > 0 ? ` Alternative: ${res.alternatives[0]}` : '';
    return {
      view: 'week-plan',
      relaySummary: true,
      cardSummary: `unchanged week plan (${plan.target_hours} h) — ${res.reason}`,
      cardText: `Tell the rider why it wasn't changed (${res.reason})${altText ? ' and mention: ' + res.alternatives[0] : ''}.`,
      text: `Could not adjust week of ${weekStart}: ${res.reason}${altText}`,
      structuredContent: {
        blocked: true,
        error_code: res.error_code,
        blocked_reason: res.reason,
        alternatives: res.alternatives,
        plan: res.plan,
        today,
      },
    };
  }

  const updated = await store.saveTrainingPlan(res.plan);
  const changedDates = res.changed_days.map((c) => c.local_date);
  const lines = [
    `Updated week of ${weekStart}: ${res.change_summary}`,
    ...updated.days.map((d) => `- ${d.local_date}: ${d.workout_title} (${d.target_duration_min}m, fuel: ${d.fuel_day_type})`),
  ];

  const out: ToolOutput = {
    view: 'week-plan',
    relaySummary: true,
    cardSummary: `updated week plan (${res.change_summary})`,
    text: lines.join('\n'),
    structuredContent: {
      plan: updated,
      changed_days: res.changed_days,
      changed_dates: changedDates,
      previous_hours: res.previous_hours,
      new_hours: res.new_hours,
      delta_min: res.delta_min,
      change_summary: res.change_summary,
      warnings: res.warnings,
      today,
    },
  };
  await store.recordAuditEvent({
    event_type: 'plan_adjusted',
    source: 'mcp',
    actor: 'rider',
    tool_name: 'adjust_plan',
    entity_type: 'training_plans',
    entity_id: updated.week_start,
    detail: {
      reason: input.reason ?? 'schedule',
      week_start: updated.week_start,
      previous_hours: res.previous_hours,
      new_hours: res.new_hours,
      delta_min: res.delta_min,
      changed_dates: changedDates,
      change_summary: res.change_summary,
      note: note ?? null,
    },
  });
  await store.saveIdempotent('adjust_plan', input.client_id, out);
  return out;
}

// 9. log_activity (supports single ride, bulk import, and FIT/GPX/TCX original-file ingest with dedupe & silent backfill)

/**
 * Hourly proactive loop runner (called by GitHub Actions cron -> GET /api/cron/daily-loop):
 * 1. Morning daily brief email fallback (only if not viewed in chat within fallback_delay_min,
 *    not paused, and unanswered_nudges < 3).
 * 2. Day-before pre-ride briefing rich HTML email (~18:00 local for tomorrow's key rides:
 *    picked options, planned events, or long/event plan days) + morning-of weather delta alert
 *    (~90 min before rollout, quiet unless rain/wind/temp shifted materially).
 * 3. Sunday 18:00 local weekly insight email (with signed PNG trend chart + cycling digest).
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import {
  addCalendarDays,
  BRAND,
  formatDistance,
  formatDurationHuman,
  generateWeeklyPlan,
  getDayTypeFuelCue,
  isoWeekStart,
  loadMethodLabel,
  parseClockMinutes,
  type ActivityRecord,
  type RiderProfile,
} from '@pedalcrew/coach-core';
import { appBaseUrl } from '../mcp/config';
import { buildLivePreRideBrief } from '../mcp/preRideBriefService';
import { createSupabaseStore } from '../mcp/store';
import { signChartToken } from './charts';
import { getWeeklyCyclingDigest } from './digest';
import { buildMorningWeatherUpdateEmail, buildPreRideBriefEmail } from './preRideEmail';
import { renderEmailShell } from './emailTemplate';
import { sendGuardedEmail } from './resend';

export interface DailyLoopRunSummary {
  checked_riders: number;
  morning_fallbacks_sent: number;
  event_briefs_sent: number;
  morning_weather_updates_sent: number;
  weekly_insights_sent: number;
  skipped: number;
}

function localClockParts(now: Date, timeZone: string): { isoDate: string; hour: number; minute: number; weekday: number } {
  try {
    const fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      weekday: 'short',
      hour12: false,
    });
    const parts = Object.fromEntries(fmt.formatToParts(now).map((p) => [p.type, p.value]));
    const wdMap: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
    return {
      isoDate: `${parts.year}-${parts.month}-${parts.day}`,
      hour: Number(parts.hour) % 24,
      minute: Number(parts.minute),
      weekday: wdMap[parts.weekday] ?? 0,
    };
  } catch {
    return {
      isoDate: now.toISOString().slice(0, 10),
      hour: now.getUTCHours(),
      minute: now.getUTCMinutes(),
      weekday: now.getUTCDay(),
    };
  }
}

async function runWithConcurrency<T>(items: T[], limit: number, worker: (item: T) => Promise<void>): Promise<void> {
  let idx = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (idx < items.length) {
      const current = items[idx++];
      await worker(current);
    }
  });
  await Promise.all(workers);
}

export async function runHourlyDailyLoop(supabase: SupabaseClient, now = new Date()): Promise<DailyLoopRunSummary> {
  const summary: DailyLoopRunSummary = {
    checked_riders: 0,
    morning_fallbacks_sent: 0,
    event_briefs_sent: 0,
    morning_weather_updates_sent: 0,
    weekly_insights_sent: 0,
    skipped: 0,
  };

  const PAGE_SIZE = 200;
  const CONCURRENCY = 5;
  let offset = 0;

  while (true) {
    const { data: profiles } = await supabase
      .from('rider_profiles')
      .select('*')
      .not('email', 'is', null)
      .range(offset, offset + PAGE_SIZE - 1);
    const riders = ((profiles ?? []) as RiderProfile[]).filter((r) => Boolean(r.email));
    if (riders.length === 0) break;

    const userIds = riders.map((r) => r.user_id);
    const { data: prefsRows } = await supabase
      .from('daily_loop_prefs')
      .select('*')
      .in('user_id', userIds);
    const prefsByUser = new Map<string, Record<string, unknown>>();
    for (const p of (prefsRows ?? []) as Array<Record<string, unknown>>) {
      if (typeof p.user_id === 'string') prefsByUser.set(p.user_id, p);
    }

    await runWithConcurrency(riders, CONCURRENCY, async (rider) => {
      if (!rider.email) return;
      const riderEmail: string = rider.email;
      summary.checked_riders++;
      const prefs = (prefsByUser.get(rider.user_id) ?? null) as {
        paused_until?: string | null;
        email_fallback_enabled?: boolean;
        unanswered_nudges?: number;
        brief_time_local?: string | null;
        fallback_delay_min?: number | null;
        last_brief_viewed_at?: string | null;
        pre_ride_email_enabled?: boolean;
        weekly_email_enabled?: boolean;
        weekly_insights_enabled?: boolean;
        weekly_digest_enabled?: boolean;
      } | null;

    const clock = localClockParts(now, rider.timezone || 'America/Los_Angeles');
    if (prefs?.paused_until && clock.isoDate <= prefs.paused_until) {
      summary.skipped++;
      return;
    }

    // 1. Morning brief email fallback
    if (prefs?.email_fallback_enabled !== false && (prefs?.unanswered_nudges ?? 0) < 3) {
      const [bh, bm] = String(prefs?.brief_time_local ?? '07:00').split(':').map(Number);
      const delayMin = prefs?.fallback_delay_min ?? 120;
      const nowMin = clock.hour * 60 + clock.minute;
      const dueMin = bh * 60 + bm + delayMin;
      const viewedToday = prefs?.last_brief_viewed_at
        ? localClockParts(new Date(prefs.last_brief_viewed_at), rider.timezone).isoDate === clock.isoDate
        : false;

      if (!viewedToday && nowMin >= dueMin && nowMin < dueMin + 60) {
        const weekStart = isoWeekStart(clock.isoDate);
        const store = createSupabaseStore(supabase, rider.user_id, riderEmail);
        const savedPlan = await store.getTrainingPlan(weekStart);
        const plan = savedPlan ?? generateWeeklyPlan(rider, weekStart);
        const todayPlan = plan.days.find((d) => d.local_date === clock.isoDate);
        const fuel = getDayTypeFuelCue(todayPlan?.fuel_day_type ?? 'easy', rider.weight_kg);
        const todayReadiness = await store.getDailyReadiness(clock.isoDate);

        const res = await sendGuardedEmail({
          supabase,
          userId: rider.user_id,
          to: riderEmail,
          subject: `[${BRAND.name}] Today: ${todayPlan?.workout_title ?? 'Ride'}`,
          text: [
            ...(todayReadiness ? [`Body check: ${todayReadiness.headline}`] : []),
            `Good morning! Today's plan: ${todayPlan?.workout_title ?? 'Easy Spin'} (${todayPlan?.target_duration_min ?? 0} min).`,
            `Fuel & sleep: ${fuel.summary} ${fuel.sleep_cue}`,
            '',
            'Reply directly to this email to log a ride, weight, or adjust your week.',
          ].join('\n'),
          kind: 'morning_fallback',
          idempotencyKey: `morning/${rider.user_id}/${clock.isoDate}`,
        });

        if (res.sent) {
          summary.morning_fallbacks_sent++;
          await supabase
            .from('daily_loop_prefs')
            .upsert(
              { user_id: rider.user_id, unanswered_nudges: (prefs?.unanswered_nudges ?? 0) + 1 },
              { onConflict: 'user_id' }
            );
        }
      }
    }

    // 2. Day-before Pre-Ride Briefing rich HTML email (~18:00 local for tomorrow's key rides)
    if (prefs?.pre_ride_email_enabled !== false && clock.hour === 18) {
      const tomorrowIso = addCalendarDays(clock.isoDate, 1);

      const store = createSupabaseStore(supabase, rider.user_id, riderEmail);
      const { brief, weatherSnapshot, pickId, eventId, alreadyBriefEmailed } = await buildLivePreRideBrief(store, { date: tomorrowIso });

      if (brief.is_key_ride && !alreadyBriefEmailed) {
        const email = buildPreRideBriefEmail(brief);
        const res = await sendGuardedEmail({
          supabase,
          userId: rider.user_id,
          to: riderEmail,
          subject: email.subject,
          text: email.text,
          html: email.html,
          kind: 'event_brief',
          idempotencyKey: `pre-ride-brief/${rider.user_id}/${tomorrowIso}`,
        });

        if (res.sent) {
          summary.event_briefs_sent++;
          const sentIso = now.toISOString();
          if (pickId) {
            await supabase
              .from('ride_option_picks')
              .update({
                day_before_brief_sent_at: sentIso,
                ...(weatherSnapshot ? { morning_weather_snapshot: weatherSnapshot } : {}),
              })
              .eq('id', pickId);
          }
          if (eventId) {
            await supabase
              .from('events')
              .update({
                day_before_brief_sent_at: sentIso,
                ...(weatherSnapshot ? { morning_weather_snapshot: weatherSnapshot } : {}),
              })
              .eq('id', eventId);
          }
        }
      }
    }

    // 2b. Morning-of weather change alert (~90 min before rollout, window 60-120 min, quiet unless material change)
    if (prefs?.pre_ride_email_enabled !== false && clock.hour >= 4 && clock.hour <= 15) {
      const store = createSupabaseStore(supabase, rider.user_id, riderEmail);
      const { brief, pickId, eventId } = await buildLivePreRideBrief(store, {
        date: clock.isoDate,
        check_morning_update: true,
      });

      const startMin = parseClockMinutes(brief.ride.start_time_local);
      const nowMin = clock.hour * 60 + clock.minute;
      const minsUntilStart = startMin != null ? startMin - nowMin : null;
      const inWindow = minsUntilStart != null && minsUntilStart >= 60 && minsUntilStart <= 120;

      if (brief.is_key_ride && inWindow && brief.morning_weather_change?.changed) {
        const email = buildMorningWeatherUpdateEmail(brief, brief.morning_weather_change);
        const res = await sendGuardedEmail({
          supabase,
          userId: rider.user_id,
          to: riderEmail,
          subject: email.subject,
          text: email.text,
          html: email.html,
          kind: 'event_brief',
          idempotencyKey: `pre-ride-morning/${rider.user_id}/${clock.isoDate}`,
        });

        if (res.sent) {
          summary.morning_weather_updates_sent++;
          const sentIso = now.toISOString();
          if (pickId) {
            await supabase.from('ride_option_picks').update({ morning_update_sent_at: sentIso }).eq('id', pickId);
          }
          if (eventId) {
            await supabase.from('events').update({ morning_update_sent_at: sentIso }).eq('id', eventId);
          }
        }
      }
    }

    // 3. Sunday 18:00 local weekly insight email
    if (prefs?.weekly_email_enabled !== false && clock.weekday === 0 && clock.hour === 18) {
      const weekAgoIso = addCalendarDays(clock.isoDate, -6);

      const { data: acts } = await supabase
        .from('activities')
        .select('*')
        .eq('user_id', rider.user_id)
        .gte('local_date', weekAgoIso);
      const weekActs = (acts ?? []) as ActivityRecord[];
      const totalSec = weekActs.reduce((s, a) => s + a.duration_s, 0);
      const totalDist = weekActs.reduce((s, a) => s + (a.distance_m ?? 0), 0);
      const loadMethod = weekActs.find((a) => a.load_method !== 'none')?.load_method ?? 'none';

      const chartToken = signChartToken({
        title: 'This Week — Ride Duration',
        unit: 'min',
        labels: weekActs.slice(0, 7).reverse().map((a) => a.local_date.slice(5)),
        values: weekActs.slice(0, 7).reverse().map((a) => Math.round(a.duration_s / 60)),
        coverageNote: `Load method: ${loadMethodLabel(loadMethod)}`,
      });
      const chartUrl = `${appBaseUrl()}/api/charts/${chartToken}.png`;
      const digest = prefs?.weekly_digest_enabled !== false ? getWeeklyCyclingDigest() : [];

      const text = [
        `Week in review (${weekAgoIso} to ${clock.isoDate}): ${weekActs.length} rides, ${formatDurationHuman(totalSec)}, ${formatDistance(totalDist, rider.unit_system)}.`,
        `Load tracking: ${loadMethodLabel(loadMethod)}.`,
        `Trend chart: ${chartUrl}`,
        'Ask Pedal Crew in chat for progress, trends, or any question about your rides.',
        digest.length > 0 ? '\nWeekly Cycling Digest:\n' + digest.map((d) => `• ${d.title}: ${d.summary}`).join('\n') : '',
        '\nWeekend ride options: ask Pedal Crew in chat to "suggest three plans for this weekend" anytime, or turn on the Wednesday evening Weekend Preview routine.',
        '\nReply directly to log a ride, update your weight, or adjust next week.',
      ]
        .filter(Boolean)
        .join('\n');

      const res = await sendGuardedEmail({
        supabase,
        userId: rider.user_id,
        to: riderEmail,
        subject: `[${BRAND.name}] Your Weekly Cycling Insights (${clock.isoDate})`,
        text,
        html: renderEmailShell({
        kicker: 'Weekly Review',
        title: `${weekActs.length} rides · ${formatDurationHuman(totalSec)} · ${formatDistance(totalDist, rider.unit_system)}`,
        bodyHtml: `<p style="margin:0 0 12px;"><img src="${chartUrl}" alt="Weekly Ride Duration" width="552" style="max-width:100%;border-radius:10px;display:block;" /></p><p style="margin:0 0 10px;color:#cbd5e1;font-size:14px;line-height:1.5;">Ask Pedal Crew in chat anytime for progress charts, trends, or questions about your rides.</p><p style="margin:0;color:#cbd5e1;font-size:14px;line-height:1.5;"><strong>Weekend ride options:</strong> ask Pedal Crew in chat to &ldquo;suggest three plans for this weekend&rdquo; anytime.</p>`,
      }),
        kind: 'weekly_insight',
        idempotencyKey: `weekly/${rider.user_id}/${clock.isoDate}`,
      });
      if (res.sent) summary.weekly_insights_sent++;
      }
    });

    if ((profiles ?? []).length < PAGE_SIZE) break;
    offset += PAGE_SIZE;
  }

  return summary;
}

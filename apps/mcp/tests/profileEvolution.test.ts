import { describe, expect, it } from 'vitest';
import { createMemoryStore } from './helpers/memoryStore';
import {
  CURRENT_SETUP_VERSION,
  PROFILE_FIELDS,
  buildConvertedGoal,
  evolveRiderProfile,
  inferBackfillSetupVersion,
  recordProfileQuestionSkip,
  selectProfileQuestion,
} from '../lib/mcp/profileFields';
import {
  runGetOnboarding,
  runGetRideOptions,
  runGetTodayBrief,
  runLogActivity,
  runLogMeasurement,
  runSetProfile,
} from '../lib/mcp/tools';
import { renderMcpViewHtml } from '../lib/mcp/views';

describe('Profile Evolution & Setup Versioning', () => {
  it('registers all required profile fields with versions and features', () => {
    const ids = new Set(PROFILE_FIELDS.map((f) => f.id));
    for (const required of [
      'goal',
      'goal_type',
      'target_distance',
      'target_date',
      'weekly_commitment',
      'age_range',
      'sex',
      'ride_type',
      'city',
      'weight_kg',
      'ftp_w',
      'max_hr_bpm',
      'units',
    ]) {
      expect(ids.has(required as never), `Missing field ${required}`).toBe(true);
    }
    for (const f of PROFILE_FIELDS) {
      expect(f.introduced_in_version).toBeGreaterThanOrEqual(1);
      expect(f.introduced_in_version).toBeLessThanOrEqual(CURRENT_SETUP_VERSION);
      expect(f.features.length).toBeGreaterThan(0);
    }
  });

  it('sets setup_version = CURRENT_SETUP_VERSION and whats_new_seen_version on onboarding completion', async () => {
    const store = createMemoryStore();
    await runSetProfile(store, {
      onboarding_step: 'complete',
      goal_title: 'Ride farther',
      weekly_hours_target: 5,
    });
    const prof = await store.getProfile();
    expect(prof.setup_version).toBe(CURRENT_SETUP_VERSION);
    expect(prof.whats_new_seen_version).toBe(CURRENT_SETUP_VERSION);

    // Brand-new v4 rider does NOT get a "What's new" banner on their first brief
    const brief = await runGetTodayBrief(store, {});
    const sc = brief.structuredContent as Record<string, unknown>;
    expect(sc.whats_new).toBeUndefined();

    // Direct get_onboarding(done) also stamps setup_version
    const store2 = createMemoryStore();
    await runGetOnboarding(store2, { step: 'done' });
    const prof2 = await store2.getProfile();
    expect(prof2.setup_version).toBe(CURRENT_SETUP_VERSION);
    expect(prof2.whats_new_seen_version).toBe(CURRENT_SETUP_VERSION);
  });

  it('backfills setup_version accurately from existing rider data (v1..v4)', () => {
    const base = {
      user_id: 'u1',
      timezone: 'America/Los_Angeles',
      unit_system: 'imperial' as const,
      segment: 'enthusiast' as const,
      philosophy: 'pyramidal' as const,
      involvement: 'week_by_week' as const,
      onboarding_completed_at: '2027-01-01T09:25:00.000Z',
    };
    expect(inferBackfillSetupVersion(base, [])).toBe(1);
    expect(inferBackfillSetupVersion({ ...base, age_range: '40_49' }, [])).toBe(2);
    expect(
      inferBackfillSetupVersion(base, [
        { id: 'g1', user_id: 'u1', title: 'Ride farther', measure: 'distance', measure_params: { onboarding_goal: 'ride_farther' }, priority: 1, status: 'active' },
      ])
    ).toBe(3);
    expect(
      inferBackfillSetupVersion(
        { ...base, onboarding_completed_at: '2027-01-02T01:00:00.000Z' },
        [{ id: 'g1', user_id: 'u1', title: 'Ride farther', measure: 'distance', measure_params: { onboarding_goal: 'ride_farther' }, priority: 1, status: 'active' }]
      )
    ).toBe(4);
  });

  it('lazily converts legacy v1 goal strings once on read with an audit event and keeps it idempotent', async () => {
    const store = createMemoryStore(undefined, undefined, undefined, {
      profile: {
        onboarding_completed_at: '2027-01-01T09:25:00.000Z',
        setup_version: 1,
        whats_new_seen_version: 1,
        city: 'Redmond, WA',
      },
    });
    await store.upsertGoal({
      title: 'Ride my first 60-mile ride',
      measure: 'event',
      measure_params: {},
      priority: 1,
      status: 'active',
    });

    // Pure conversion check
    const goalsBefore = await store.listGoals();
    const convPreview = buildConvertedGoal(goalsBefore[0], 1);
    expect(convPreview).not.toBeNull();
    expect(convPreview?.title).toBe('Ride farther, 60 miles');
    expect(convPreview?.measure).toBe('distance');
    expect(convPreview?.measure_params.onboarding_goal).toBe('ride_farther');
    expect(convPreview?.measure_params.legacy_title).toBe('Ride my first 60-mile ride');

    // First brief call triggers lazy conversion + one-time What's New
    const brief1 = await runGetTodayBrief(store, {});
    const sc1 = brief1.structuredContent as Record<string, unknown>;
    const activeGoals1 = sc1.active_goals as Array<{ title: string; measure: string; measure_params: Record<string, unknown> }>;
    expect(activeGoals1[0].title).toBe('Ride farther, 60 miles');
    expect(activeGoals1[0].measure).toBe('distance');
    expect(activeGoals1[0].measure_params.onboarding_goal).toBe('ride_farther');
    expect(activeGoals1[0].measure_params.legacy_title).toBe('Ride my first 60-mile ride');

    // What's New shown once on first brief
    expect(sc1.whats_new).toBeDefined();
    expect((sc1.whats_new as { line: string }).line).toMatch(/New:/i);

    // Second brief call: NO duplicate conversion audit event, NO second What's New
    const brief2 = await runGetTodayBrief(store, {});
    const sc2 = brief2.structuredContent as Record<string, unknown>;
    expect(sc2.whats_new).toBeUndefined();

    const audits = await store.listAuditEvents(50);
    expect(audits.filter((a) => a.event_type === 'profile_auto_converted')).toHaveLength(1);
    expect(audits.filter((a) => a.event_type === 'whats_new_shown')).toHaveLength(1);
  });

  it('infers missing fields (ride_type, weight_kg, ftp_w, max_hr_bpm) with provenance and NEVER overwrites rider-given values', async () => {
    const store = createMemoryStore(undefined, undefined, undefined, {
      profile: {
        onboarding_completed_at: '2027-01-01T09:25:00.000Z',
        setup_version: 1,
        whats_new_seen_version: 4,
        city: 'Redmond, WA',
        ftp_w: 240,
        field_provenance: {
          ftp_w: { source: 'rider', updated_at: '2027-01-01T09:25:00.000Z' },
        },
      },
    });

    // Log a road ride with power/HR and a weight observation
    await runLogActivity(store, {
      title: 'Sammamish River Trail Road Spin',
      sport: 'road',
      duration_min: 75,
      distance: 24,
      distance_unit: 'mi',
      avg_power_w: 195,
      max_hr_bpm: 178,
      source: 'strava',
    });
    await runLogMeasurement(store, {
      type_code: 'weight_kg',
      value: 73.4,
      unit: 'kg',
      source: 'garmin',
    });

    await runGetTodayBrief(store, {});
    const prof = await store.getProfile();

    expect(prof.ride_type).toBe('road');
    expect(prof.weight_kg).toBe(73.4);
    expect(prof.max_hr_bpm).toBe(178);
    expect(prof.field_provenance?.ride_type?.source).toBe('inferred');
    expect(prof.field_provenance?.weight_kg?.source).toBe('inferred');
    expect(prof.field_provenance?.max_hr_bpm?.source).toBe('inferred');

    // Rider-given FTP must NOT be overwritten
    expect(prof.ftp_w).toBe(240);
    expect(prof.field_provenance?.ftp_w?.source).toBe('rider');
  });

  it('enforces at most 1 question per day across all surfaces and applies 30-day / permanent skip rules', async () => {
    const store = createMemoryStore(undefined, undefined, undefined, {
      profile: {
        onboarding_completed_at: '2027-01-01T09:25:00.000Z',
        setup_version: 1,
        whats_new_seen_version: 4,
        city: 'Redmond, WA',
      },
    });

    // First brief surfaces 1 question (age_range is highest priority on today_brief)
    const brief1 = await runGetTodayBrief(store, {});
    const q1 = (brief1.structuredContent as { profile_question?: { field_id: string; options: Array<{ label: string; tool_args: Record<string, unknown> }>; skip_tool_args: Record<string, unknown> } }).profile_question;
    expect(q1).toBeDefined();
    expect(q1!.field_id).toBe('age_range');
    // Card text must NOT repeat the question options
    expect(brief1.cardText).not.toContain('Under 30');
    // Model-readable fallback text DOES contain it for no-card hosts
    expect(brief1.text).toContain('Quick question');

    // Answering via set_profile (as card tools/call does) saves age_range with rider provenance
    const opt40 = q1!.options.find((o) => o.label === '40–49')!;
    const saveRes = await runSetProfile(store, opt40.tool_args);
    expect((saveRes.structuredContent as { question_answered?: boolean }).question_answered).toBe(true);
    const profAfter = await store.getProfile();
    expect(profAfter.age_range).toBe('40_49');
    expect(profAfter.field_provenance?.age_range?.source).toBe('rider');

    // Same day: calling get_today_brief again MUST NOT ask a 2nd question (sex)
    const briefSameDay = await runGetTodayBrief(store, {});
    expect((briefSameDay.structuredContent as { profile_question?: unknown }).profile_question).toBeUndefined();

    // Same day: calling get_ride_options MUST NOT ask a 2nd question either (1/day across ALL surfaces!)
    const rideOptsSameDay = await runGetRideOptions(store, { scope: 'weekend', city: 'Redmond, WA' });
    expect((rideOptsSameDay.structuredContent as { state?: string }).state).not.toBe('needs_ride_type');

    // Next day: test skip rules on 'sex'
    const day2 = new Date('2027-01-03T16:00:00.000Z');
    const evoDay2 = await evolveRiderProfile(store, {
      surface: 'today_brief',
      riderToday: '2027-01-03',
      includeWhatsNew: false,
      now: day2,
    });
    expect(evoDay2.profile_question?.field_id).toBe('sex');

    // 1st skip -> suppressed for 30 days
    const skip1 = await recordProfileQuestionSkip(store, {
      field_id: 'sex',
      surface: 'today_brief',
      riderToday: '2027-01-03',
      now: day2,
    });
    expect(skip1.permanently_suppressed).toBe(false);
    expect(skip1.next_eligible_at).toBeTruthy();

    // 10 days later -> 'sex' is still suppressed
    const day12 = new Date('2027-01-13T16:00:00.000Z');
    const qDay12 = await selectProfileQuestion(
      store,
      {
        profile: await store.getProfile(),
        goals: [],
        events: [],
        activities: [],
        observations: [],
        memberships: [],
        ridePicks: [],
        localRides: [],
        now: day12,
      },
      'today_brief',
      '2027-01-13'
    );
    expect(qDay12?.field_id).not.toBe('sex');

    // 31 days later -> 'sex' becomes eligible again
    const day34 = new Date('2027-02-03T17:00:00.000Z');
    const qDay34 = await selectProfileQuestion(
      store,
      {
        profile: await store.getProfile(),
        goals: [],
        events: [],
        activities: [],
        observations: [],
        memberships: [],
        ridePicks: [],
        localRides: [],
        now: day34,
      },
      'today_brief',
      '2027-02-03'
    );
    expect(qDay34?.field_id).toBe('sex');

    // 2nd skip -> permanently suppressed (never asked again even a year later)
    const skip2 = await recordProfileQuestionSkip(store, {
      field_id: 'sex',
      surface: 'today_brief',
      riderToday: '2027-02-03',
      now: day34,
    });
    expect(skip2.permanently_suppressed).toBe(true);
    expect(skip2.next_eligible_at).toBeNull();

    const nextYear = new Date('2028-02-03T17:00:00.000Z');
    const qNextYear = await selectProfileQuestion(
      store,
      {
        profile: await store.getProfile(),
        goals: [],
        events: [],
        activities: [],
        observations: [],
        memberships: [],
        ridePicks: [],
        localRides: [],
        now: nextYear,
      },
      'today_brief',
      '2028-02-03'
    );
    expect(qNextYear?.field_id).not.toBe('sex');
  });

  it('keeps external_connections and ride_account_statuses completely untouched during profile evolution', async () => {
    const store = createMemoryStore(undefined, undefined, undefined, {
      profile: {
        onboarding_completed_at: '2027-01-01T09:25:00.000Z',
        setup_version: 1,
        whats_new_seen_version: 1,
      },
    });
    await store.upsertConnection('intervals_icu', 'connected');
    await store.upsertRideAccountStatus({
      service: 'strava',
      service_label: 'Strava',
      capabilities: ['ride_pulls'],
      status: 'ready',
      checked_at: '2027-01-01T10:00:00.000Z',
    });

    await runGetTodayBrief(store, {});

    const [conns, statuses] = await Promise.all([
      store.listConnections(),
      store.listRideAccountStatuses(),
    ]);
    expect(conns).toHaveLength(1);
    expect(conns[0].status).toBe('connected');
    expect(statuses).toHaveLength(1);
    expect(statuses[0].status).toBe('ready');
  });

  it('renders What’s New line and inline tools/call Quick Question tap row in today-brief HTML', () => {
    const html = renderMcpViewHtml('today-brief');
    expect(html).toContain('renderWhatsNewLine');
    expect(html).toContain('renderProfileQuestionTile');
    expect(html).toContain('callServerToolInline');
    expect(html).toContain('quick-q-tile');
  });
});

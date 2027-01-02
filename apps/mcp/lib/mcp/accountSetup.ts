/**
 * Zero-credential Chat-App Ride Account Automation.
 * Pedal Crew stores ONLY status flags (ready | needs_signin | not_used | not_set_up) and linked service names.
 * Up front, only universal accounts (Strava, Garmin Connect, Ride with GPS) are listed.
 * Clubs appear only when the rider has a membership (add_club / "I ride with...") or picked a club ride,
 * sourced from the shared per-area local_clubs directory; club sign-in is just-in-time only when registration requires it.
 */

import type { ActivityRecord, RiderProfile } from '@pedalcrew/coach-core';
import type { LocalClubRecord, RideOptionPickRecord, RiderClubMembershipRecord } from './rideOptions';

export type RideAccountServiceStatus = 'ready' | 'needs_signin' | 'not_used' | 'not_set_up';
export type RideAccountCapability = 'ride_pulls' | 'routes_to_garmin' | 'daily_body_check' | 'event_signups';

export interface RideAccountStatusRecord {
  id: string;
  user_id: string;
  service: string;
  service_label: string;
  service_url?: string | null;
  capabilities: RideAccountCapability[];
  status: RideAccountServiceStatus;
  linked_to: string[];
  checked_at?: string | null;
  updated_at?: string;
}

export interface AccountSetupServiceItem {
  service: string;
  label: string;
  url: string;
  capabilities: RideAccountCapability[];
  capability_labels: string[];
  status: RideAccountServiceStatus;
  linked_to: string[];
  checked_at: string | null;
  default_selected: boolean;
  just_in_time?: boolean;
  signin_url: string;
  linking_step?: string | null;
  verify_check: string;
}

export interface AutomationPathSelection {
  garmin_route_path: 'rwgps_send_to_garmin' | 'garmin_connect_gpx_import' | 'needs_setup';
  ride_pull_path: 'strava' | 'garmin_connect' | 'default_strava_or_garmin';
  needs_signin_services: Array<{ service: string; label: string; capabilities: RideAccountCapability[] }>;
}

const CAP_LABELS: Record<RideAccountCapability, string> = {
  ride_pulls: 'Ride pulls',
  routes_to_garmin: 'Routes to Garmin',
  daily_body_check: 'Daily body check (HRV, resting HR, sleep)',
  event_signups: 'Event sign-ups (just-in-time)',
};

export function slugifyClubService(name: string): string {
  const clean = name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  return clean ? `club_${clean.slice(0, 44)}` : 'club_site';
}

export function buildAccountSetupItems(input: {
  profile: RiderProfile;
  activities: ActivityRecord[];
  memberships: RiderClubMembershipRecord[];
  savedStatuses: RideAccountStatusRecord[];
  picks?: RideOptionPickRecord[];
  localClubs?: LocalClubRecord[];
}): AccountSetupServiceItem[] {
  const { profile, activities, memberships, savedStatuses, picks = [], localClubs = [] } = input;
  const byService = new Map(savedStatuses.map((s) => [s.service, s]));
  const clubDirByName = new Map(localClubs.map((c) => [c.name.toLowerCase(), c]));

  const gearStr = JSON.stringify(profile.gear ?? {}).toLowerCase();
  const usesGarmin =
    /garmin|edge|forerunner|fenix|epix/.test(gearStr) ||
    activities.some((a) => a.source === 'garmin');
  const usesStrava =
    activities.some((a) => a.source === 'strava') || !usesGarmin;

  const items: AccountSetupServiceItem[] = [];

  const addItem = (
    base: Omit<AccountSetupServiceItem, 'capability_labels' | 'status' | 'linked_to' | 'checked_at'>
  ) => {
    const saved = byService.get(base.service);
    items.push({
      ...base,
      capability_labels: base.capabilities.map((c) => CAP_LABELS[c]),
      status: saved?.status ?? 'not_set_up',
      linked_to: saved?.linked_to ?? [],
      checked_at: saved?.checked_at ?? null,
    });
  };

  // Universal accounts only up front: Strava, Garmin Connect, Ride with GPS
  addItem({
    service: 'strava',
    label: 'Strava',
    url: 'https://www.strava.com',
    capabilities: ['ride_pulls'],
    default_selected: usesStrava,
    signin_url: 'https://www.strava.com/login',
    linking_step: null,
    verify_check: 'Strava dashboard loads showing the rider’s athlete name.',
  });

  addItem({
    service: 'garmin_connect',
    label: 'Garmin Connect',
    url: 'https://connect.garmin.com',
    capabilities: ['ride_pulls', 'routes_to_garmin', 'daily_body_check'],
    default_selected: usesGarmin || true,
    signin_url: 'https://connect.garmin.com/signin',
    linking_step:
      'Optional: if the rider also uses Strava, check Garmin Connect → Connected Apps → Strava auto-upload is on.',
    verify_check: 'Garmin Connect dashboard loads (connect.garmin.com/modern/home) showing activities and Health Stats (HRV, resting HR, sleep, Body Battery).',
  });

  addItem({
    service: 'ride_with_gps',
    label: 'Ride with GPS',
    url: 'https://ridewithgps.com',
    capabilities: ['routes_to_garmin'],
    default_selected: profile.ride_type !== 'mtb',
    signin_url: 'https://ridewithgps.com/login',
    linking_step:
      'One-time link: Ride with GPS → Settings → Connected Services → link Garmin Connect so one-click "Send to Garmin" works.',
    verify_check: 'Any RWGPS route page shows the "Send to Garmin" button available.',
  });

  // Dynamic club entries: ONLY from active rider memberships (add_club / "I ride with...") or picked club rides
  const addedClubs = new Set<string>();
  const registerClub = (name: string, explicitUrl?: string | null) => {
    const cleanName = name.trim();
    if (!cleanName) return;
    const svc = slugifyClubService(cleanName);
    if (addedClubs.has(svc)) return;
    addedClubs.add(svc);
    const dirMatch = clubDirByName.get(cleanName.toLowerCase());
    const clubUrl = explicitUrl || dirMatch?.url || '';
    const saved = byService.get(svc);
    addItem({
      service: svc,
      label: cleanName,
      url: clubUrl,
      capabilities: ['event_signups'],
      default_selected: saved?.status === 'ready' || saved?.status === 'needs_signin',
      just_in_time: true,
      signin_url: clubUrl,
      linking_step: null,
      verify_check: `${cleanName} account page loads signed in (only needed if registering for a ride requires an account — many club rides need no login).`,
    });
  };

  for (const m of memberships) {
    if (m.status === 'muted') continue;
    registerClub(m.club_name, m.club_url);
  }

  for (const p of picks) {
    if (p.organizer && (p.option_kind === 'club' || p.option_kind === 'organized')) {
      registerClub(p.organizer, p.registration_url || p.source_url);
    }
  }

  // Include any previously reported club status
  for (const saved of savedStatuses) {
    if (items.some((i) => i.service === saved.service)) continue;
    addItem({
      service: saved.service,
      label: saved.service_label,
      url: saved.service_url || '',
      capabilities: saved.capabilities.length > 0 ? saved.capabilities : ['event_signups'],
      default_selected: saved.status === 'ready' || saved.status === 'needs_signin',
      just_in_time: true,
      signin_url: saved.service_url || '',
      linking_step: null,
      verify_check: `${saved.service_label} account page loads signed in.`,
    });
  }

  return items;
}

export function resolveAutomationPaths(statuses: RideAccountStatusRecord[]): AutomationPathSelection {
  const byService = new Map(statuses.map((s) => [s.service, s]));
  const rwgps = byService.get('ride_with_gps');
  const garmin = byService.get('garmin_connect');
  const strava = byService.get('strava');

  let garmin_route_path: AutomationPathSelection['garmin_route_path'] = 'needs_setup';
  if (rwgps?.status === 'ready' && rwgps.linked_to.includes('garmin_connect')) {
    garmin_route_path = 'rwgps_send_to_garmin';
  } else if (garmin?.status === 'ready') {
    garmin_route_path = 'garmin_connect_gpx_import';
  }

  let ride_pull_path: AutomationPathSelection['ride_pull_path'] = 'default_strava_or_garmin';
  if (strava?.status === 'ready') {
    ride_pull_path = 'strava';
  } else if (garmin?.status === 'ready') {
    ride_pull_path = 'garmin_connect';
  }

  const needs_signin_services = statuses
    .filter((s) => s.status === 'needs_signin')
    .map((s) => ({ service: s.service, label: s.service_label, capabilities: s.capabilities }));

  return { garmin_route_path, ride_pull_path, needs_signin_services };
}

export function buildDailyBriefNeedsSigninNote(statuses: RideAccountStatusRecord[]): string | null {
  const expired = statuses.filter((s) => s.status === 'needs_signin');
  if (expired.length === 0) return null;
  const first = expired[0];
  const why = first.capabilities.includes('routes_to_garmin')
    ? 'before your next Garmin route push'
    : first.capabilities.includes('ride_pulls')
      ? 'to keep pulling your rides automatically'
      : 'before your next event sign-up';
  if (expired.length === 1) {
    return `${first.service_label} needs a quick sign-in again ${why}.`;
  }
  const names = expired.map((e) => e.service_label).join(' and ');
  return `${names} need a quick sign-in again to keep your ride automations running.`;
}

export const HOST_ACCOUNT_SETUP_INSTRUCTIONS = [
  'Sign in once to each selected universal service (Strava, Garmin Connect, Ride with GPS) in YOUR OWN browser using your own secure login form or credential vault. NEVER ask the rider for passwords in chat text, and NEVER send usernames, emails, passwords, cookies, or tokens to Pedal Crew.',
  'Do NOT ask for club site logins up front — many club rides need no account. Club sign-in is just-in-time: only when registering for a club/organized ride actually requires an account, ask the rider once right then via your secure login flow, remember it, and call report_account_status.',
  'Complete one-time linking that unlocks one-click automation: (a) Ride with GPS → Settings → Connected Services → link Garmin Connect so "Send to Garmin" works in one click; (b) optionally check Garmin Connect → Connected Apps → Strava auto-upload if the rider uses both.',
  'Verify each service with a harmless read-only check (Strava dashboard loads with athlete name; Garmin Connect activities page loads; Ride with GPS shows "Send to Garmin" available).',
  'After verifying each service, call Pedal Crew report_account_status({ service, status: "ready" | "needs_signin" | "not_used", linked_to, checked_at }). Pedal Crew stores ONLY status flags.',
  'Re-auth only on failure: never nag on a schedule. If a future automation fails because a session expired, call report_account_status({ service, status: "needs_signin" }), ask the rider once to sign in again right then, retry, and report "ready".',
].join(' ');

export function resolveWearableBodyCheckSource(statuses: RideAccountStatusRecord[]): {
  source: 'garmin' | 'whoop' | 'oura' | 'apple_health';
  label: string;
  url: string;
} {
  const byService = new Map(statuses.map((s) => [s.service, s]));
  if (byService.get('whoop')?.status === 'ready') {
    return { source: 'whoop', label: 'WHOOP', url: 'https://app.whoop.com' };
  }
  if (byService.get('oura')?.status === 'ready') {
    return { source: 'oura', label: 'Oura', url: 'https://cloud.ouraring.com' };
  }
  if (byService.get('apple_health')?.status === 'ready') {
    return { source: 'apple_health', label: 'Apple Health', url: '' };
  }
  return { source: 'garmin', label: 'Garmin Connect', url: 'https://connect.garmin.com/modern/home' };
}

import { isIntervalsOAuthConfigured } from '../../ingest/intervalsOAuth';
import { signActivityUploadToken } from '../../ingest/uploadToken';
import {
  buildAccountSetupItems,
  HOST_ACCOUNT_SETUP_INSTRUCTIONS,
  resolveAutomationPaths,
  type RideAccountCapability,
  type RideAccountServiceStatus,
} from '../accountSetup';
import { appBaseUrl } from '../config';
import type { PedalCrewStore } from '../store';
import { buildRecommendedRoutines } from './onboarding';
import { normalizeCityKey } from './ridesOut';
import { type ToolOutput } from './shared';

export async function runConnectSource(
  store: PedalCrewStore,
  input: { provider: 'strava' | 'garmin' | 'intervals_icu' | 'apple_health' | 'google_health_connect' | 'whoop' | 'oura'; action: 'status' | 'start' | 'revoke' }
): Promise<ToolOutput> {
  const [profile, prefs] = await Promise.all([store.getProfile(), store.getPrefs()]);
  const providerName =
    input.provider === 'intervals_icu'
      ? 'Intervals.icu'
      : input.provider === 'garmin'
        ? 'Garmin Connect'
        : input.provider === 'strava'
          ? 'Strava'
          : input.provider.charAt(0).toUpperCase() + input.provider.slice(1);

  const intervalsConfigured = isIntervalsOAuthConfigured();
  const intervalsConnectUrl = `${appBaseUrl()}/connect/intervals`;

  if (input.action === 'revoke') {
    if (input.provider === 'intervals_icu') {
      await store.revokeIntervalsOAuth();
    } else {
      await store.upsertConnection(input.provider, 'revoked');
      await store.recordAuditEvent({
        event_type: 'source_disconnected',
        source: input.provider,
        actor: 'rider',
        tool_name: 'connect_source',
        entity_type: 'external_connections',
        entity_id: input.provider,
        detail: { provider: input.provider },
      });
    }
    const connections = await store.listConnections();
    return {
      view: 'sources-status',
      cardText: `Disconnected ${providerName}.`,
      text: `Disconnected ${providerName}.`,
      structuredContent: {
        provider: input.provider,
        connections,
        intervals_oauth_configured: intervalsConfigured,
        intervals_connect_url: intervalsConnectUrl,
      },
    };
  }

  const routines = buildRecommendedRoutines(profile.timezone, prefs.brief_time_local || '07:00');
  const uploadToken = signActivityUploadToken(store.userId, 3600);
  const activityUploadUrl = `${appBaseUrl()}/api/activities/upload?token=${encodeURIComponent(uploadToken)}`;

  if (input.action === 'start') {
    await store.recordAuditEvent({
      event_type: 'source_connect_started',
      source: input.provider,
      actor: 'rider',
      tool_name: 'connect_source',
      entity_type: 'external_connections',
      entity_id: input.provider,
      detail: { provider: input.provider },
    });

    if (input.provider === 'intervals_icu' && intervalsConfigured) {
      const summary = `Connect Intervals.icu in one tap at ${intervalsConnectUrl} for instant ride pickup and automatic post-ride notes (Pedal Crew stores only a revocable OAuth token, never your password).`;
      return {
        view: 'sources-status',
        cardText: 'Open the Intervals.icu connect link to turn on instant ride pickup.',
        text: summary,
        structuredContent: {
          provider: 'intervals_icu',
          provider_label: 'Intervals.icu',
          summary,
          auth_mode: 'oauth',
          intervals_oauth_configured: true,
          intervals_connect_url: intervalsConnectUrl,
          requires_api_key: false,
          recommended_routines: routines,
        },
      };
    }

    const summary =
      `Pedal Crew never asks for your passwords or API keys. Set up the daily evening ride check in your chat app so it opens ${providerName} in your logged-in browser, downloads the original .fit file (or reads full ride stats), and logs new rides automatically.`;
    return {
      view: 'sources-status',
      cardText: `Ready to set up your daily ${providerName} ride check.`,
      text: summary,
      structuredContent: {
        provider: input.provider,
        provider_label: providerName,
        summary,
        auth_mode: 'chat_app_pull',
        intervals_oauth_configured: intervalsConfigured,
        intervals_connect_url: intervalsConnectUrl,
        requires_api_key: false,
        activity_upload_url: activityUploadUrl,
        recommended_routine: routines[1],
        recommended_routines: routines,
      },
      next_actions: [
        {
          type: 'chat_app_pull_rides',
          provider: input.provider,
          target_tool: 'log_activity',
          batch_supported: true,
          deduped: true,
          label: `Set up daily evening ride check from ${providerName}`,
        },
      ],
    };
  }

  const connections = await store.listConnections();
  return {
    view: 'sources-status',
    cardText: 'Here are your ride sources and automatic sync options.',
    text:
      connections.length > 0
        ? connections.map((c) => `${c.provider}: ${c.status}`).join(', ')
        : 'Default sync: daily evening Strava ride check through your chat app (zero passwords held). Manual logs & ride file uploads work out of the box.',
    structuredContent: {
      connections,
      built_in_sources: ['thirty_fifteen', 'manual', 'email_reply'],
      auth_mode: 'chat_app_pull',
      intervals_oauth_configured: intervalsConfigured,
      intervals_connect_url: intervalsConnectUrl,
      recommended_routine: routines[1],
      recommended_routines: routines,
    },
  };
}

// 13. export_activity_file (Action Handoff for Strava upload)

export async function runGetAccountSetup(
  store: PedalCrewStore,
  input: { services?: string[]; context?: string } = {}
): Promise<ToolOutput> {
  const [profile, activities, memberships, savedStatuses, picks] = await Promise.all([
    store.getProfile(),
    store.listActivities(40),
    store.listClubMemberships(),
    store.listRideAccountStatuses(),
    store.listRideOptionPicks({ limit: 30 }),
  ]);
  const areaKey = profile.city ? normalizeCityKey(profile.city) : '';
  const localClubs = areaKey ? await store.listLocalClubs(areaKey) : [];

  const items = buildAccountSetupItems({ profile, activities, memberships, savedStatuses, picks, localClubs });
  const filtered =
    input.services && input.services.length > 0
      ? items.map((item) => ({
          ...item,
          default_selected: input.services!.some((s) => s.toLowerCase() === item.service),
        }))
      : items;

  const automationPaths = resolveAutomationPaths(savedStatuses);
  const statusLine = filtered
    .map((i) => `${i.label}: ${i.status.replace(/_/g, ' ')}${i.linked_to.length ? ` (linked to ${i.linked_to.join(', ')})` : ''}`)
    .join(' · ');

  const summary = `Ride account automation (${filtered.length} services): ${statusLine}. Auto paths: ride pulls → ${automationPaths.ride_pull_path}; Garmin routes → ${automationPaths.garmin_route_path}.`;

  return {
    view: 'account-setup',
    text: `If the Pedal Crew card rendered above, don't restate it. If no card is visible (e.g. scheduled task), summarize this for the rider: ${summary} | Host setup instructions: ${HOST_ACCOUNT_SETUP_INSTRUCTIONS}`,
    cardText: 'Pick which accounts you want your chat app to handle, or tell me what to change.',
    structuredContent: {
      context: input.context ?? null,
      services: filtered,
      automation_paths: automationPaths,
      host_instructions: HOST_ACCOUNT_SETUP_INSTRUCTIONS,
      summary,
    },
  };
}

// 23. report_account_status
export async function runReportAccountStatus(
  store: PedalCrewStore,
  input: {
    service: string;
    status: RideAccountServiceStatus;
    linked_to?: string[];
    service_label?: string;
    service_url?: string;
    capabilities?: RideAccountCapability[];
    checked_at?: string;
  }
): Promise<ToolOutput> {
  const svcKey = input.service.trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_');
  const defaults: Record<string, { label: string; url: string; caps: RideAccountCapability[] }> = {
    strava: { label: 'Strava', url: 'https://www.strava.com', caps: ['ride_pulls'] },
    garmin_connect: { label: 'Garmin Connect', url: 'https://connect.garmin.com', caps: ['ride_pulls', 'routes_to_garmin'] },
    ride_with_gps: { label: 'Ride with GPS', url: 'https://ridewithgps.com', caps: ['routes_to_garmin'] },
    cascade_bicycle_club: { label: 'Cascade Bicycle Club', url: 'https://cascade.org', caps: ['event_signups'] },
  };
  const def = defaults[svcKey];
  const saved = await store.upsertRideAccountStatus({
    service: svcKey,
    service_label: input.service_label?.trim() || def?.label || input.service.trim(),
    service_url: input.service_url ?? def?.url ?? null,
    capabilities: input.capabilities ?? def?.caps ?? ['event_signups'],
    status: input.status,
    linked_to: (input.linked_to ?? []).map((x) => x.trim().toLowerCase()).filter(Boolean),
    checked_at: input.checked_at ?? new Date().toISOString(),
  });

  await store.recordAuditEvent({
    event_type: 'account_status_updated',
    source: 'mcp',
    actor: 'host_assistant',
    tool_name: 'report_account_status',
    entity_type: 'ride_account_statuses',
    entity_id: saved.id,
    detail: { service: saved.service, status: saved.status, linked_to: saved.linked_to },
  });

  return runGetAccountSetup(store, {
    context: `Updated ${saved.service_label} → ${saved.status.replace(/_/g, ' ')}.`,
  });
}


export async function runManageRideAccounts(
  store: PedalCrewStore,
  input: {
    action?: 'status' | 'report' | 'intervals_start' | 'intervals_revoke';
    service?: string;
    status?: RideAccountServiceStatus;
    linked_to?: string[];
    service_label?: string;
    service_url?: string;
    capabilities?: RideAccountCapability[];
    checked_at?: string;
    provider?: 'strava' | 'garmin' | 'intervals_icu' | 'apple_health' | 'google_health_connect' | 'whoop' | 'oura';
  }
): Promise<ToolOutput> {
  const action = input.action ?? 'status';
  if (action === 'report') {
    if (!input.service || !input.status) {
      return {
        text: 'To report an account status, provide service and status ("ready" | "needs_signin" | "not_used").',
        structuredContent: { ok: false, error: 'service and status are required for action="report"' },
      };
    }
    return runReportAccountStatus(store, {
      service: input.service,
      status: input.status,
      linked_to: input.linked_to,
      service_label: input.service_label,
      service_url: input.service_url,
      capabilities: input.capabilities,
      checked_at: input.checked_at,
    });
  }
  if (action === 'intervals_start') {
    return runConnectSource(store, { provider: input.provider ?? 'intervals_icu', action: 'start' });
  }
  if (action === 'intervals_revoke') {
    return runConnectSource(store, { provider: input.provider ?? 'intervals_icu', action: 'revoke' });
  }
  return runGetAccountSetup(store);
}


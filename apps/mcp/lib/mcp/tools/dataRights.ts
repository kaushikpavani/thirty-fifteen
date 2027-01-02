import { riderLocalDate } from '@pedalcrew/coach-core';
import { buildUserExportZip } from '../../dataRights/exportZip';
import { USER_OWNED_TABLES } from '../../dataRights/userTables';
import type { PedalCrewStore } from '../store';
import type { ToolOutput } from './shared';

export async function runExportMyData(store: PedalCrewStore): Promise<ToolOutput> {
  await store.recordAuditEvent({
    event_type: 'export_requested',
    source: 'mcp',
    actor: 'rider',
    tool_name: 'export_my_data',
    detail: { tables_included: USER_OWNED_TABLES.length },
  });

  const bundle = await store.exportAllUserData();
  const zipBytes = buildUserExportZip(bundle);

  const fileName = `exports/pedalcrew-export-${riderLocalDate()}.zip`;
  const downloadUrl = await store.uploadExportFile(fileName, zipBytes, 'application/zip', 86400);

  return {
    view: 'export-ready',
    cardText: `Your data archive is ready (JSON + CSV across all ${USER_OWNED_TABLES.length} tables, link valid 24 hours): ${downloadUrl}`,
    text: `Your complete Pedal Crew data archive is ready (${zipBytes.length} bytes, ${USER_OWNED_TABLES.length} tables in data.json + CSVs, valid for 24 hours): ${downloadUrl}`,
    structuredContent: {
      format: 'zip',
      format_version: 2,
      bytes: zipBytes.length,
      download_url: downloadUrl,
      expires_in_seconds: 86400,
      tables_included: [...USER_OWNED_TABLES],
      counts: {
        activities: bundle.activities.length,
        observations: bundle.observations.length,
        goals: bundle.goals.length,
        events: bundle.events.length,
        training_plans: bundle.training_plans.length,
        plan_days: bundle.plan_days.length,
        audit_events: bundle.audit_events.length,
      },
    },
  };
}

// 15. delete_my_data (two-step confirmation)
export async function runDeleteMyData(store: PedalCrewStore, input: { confirm: boolean }): Promise<ToolOutput> {
  if (!input.confirm) {
    await store.recordAuditEvent({
      event_type: 'delete_previewed',
      source: 'mcp',
      actor: 'rider',
      tool_name: 'delete_my_data',
    });
    const [activities, goals, events] = await Promise.all([
      store.listActivities(5000),
      store.listGoals(),
      store.listEvents(),
    ]);
    return {
      view: 'delete-warning',
      cardText:
        'This permanently deletes your Pedal Crew account and cloud data. Export a copy first if you want one. Should I delete it?',
      text: `This will permanently delete your Pedal Crew account (${activities.length} rides, ${goals.length} goals, ${events.length} events, preferences, and auth login). Run export_my_data first if you want a copy, then call delete_my_data with confirm: true.`,
      structuredContent: {
        confirm_required: true,
        will_delete: { activities: activities.length, goals: goals.length, events: events.length },
        export_first_hint: 'Call export_my_data to download a 24-hour ZIP archive before deleting.',
      },
    };
  }

  const res = await store.deleteAccount();
  return {
    view: 'deleted',
    cardText: 'Your Pedal Crew account and cloud data have been permanently deleted.',
    text: res.phone_note,
    structuredContent: res,
  };
}

// 20. get_ride_brief

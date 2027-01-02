import type { SupabaseClient } from '@supabase/supabase-js';

export const EXPORTS_BUCKET = 'pedalcrew-exports';
export const ACTIVITY_FILES_BUCKET = 'pedalcrew-activity-files';

export interface DeleteAccountResult {
  deleted: boolean;
  cloud_tables_cleared: boolean;
  storage_objects_deleted: number;
  auth_user_deleted: boolean;
  phone_note: string;
}

/**
 * Recursively lists all Storage object paths under `{userId}/...` in a bucket.
 * Supabase Storage list() returns folders with id === null and files with id !== null.
 */
async function listUserStoragePaths(
  serviceClient: SupabaseClient,
  bucket: string,
  prefix: string
): Promise<string[]> {
  const paths: string[] = [];
  const queue: string[] = [prefix];

  while (queue.length > 0) {
    const current = queue.shift()!;
    const { data, error } = await serviceClient.storage.from(bucket).list(current, {
      limit: 1000,
      offset: 0,
    });
    if (error || !data || data.length === 0) continue;

    for (const entry of data) {
      const fullPath = `${current}/${entry.name}`;
      if (entry.id === null) {
        queue.push(fullPath);
      } else {
        paths.push(fullPath);
      }
    }
  }

  return paths;
}

/**
 * Executes step 2 of delete_my_data using the service-role Supabase client:
 * 1. Deletes all user Storage objects in `pedalcrew-exports` under `{userId}/`
 * 2. Calls delete_user_cloud_data(p_uid) RPC (deletes all Pedal Crew + 30/15 cloud rows including audit_events)
 * 3. Deletes the auth.users record via Supabase Auth Admin API
 * Always reminds the rider that phone-local 30/15 history stays on their device unless erased there.
 */
export async function executeAccountDeletion(
  serviceClient: SupabaseClient,
  userId: string
): Promise<DeleteAccountResult> {
  let storageDeleted = 0;
  try {
    for (const bucket of [EXPORTS_BUCKET, ACTIVITY_FILES_BUCKET]) {
      const objectPaths = await listUserStoragePaths(serviceClient, bucket, userId);
      if (objectPaths.length > 0) {
        const { error: rmError } = await serviceClient.storage.from(bucket).remove(objectPaths);
        if (rmError) {
          throw new Error(`Failed to delete ${bucket} storage files: ${rmError.message}`);
        }
        storageDeleted += objectPaths.length;
      }
    }
  } catch (err) {
    // Re-throw storage deletion errors so no orphaned export file outlives its user
    throw err instanceof Error ? err : new Error(String(err));
  }

  const { error: rpcError } = await serviceClient.rpc('delete_user_cloud_data', { p_uid: userId });
  if (rpcError) {
    throw new Error(`Failed to delete cloud data: ${rpcError.message}`);
  }

  const { error: authError } = await serviceClient.auth.admin.deleteUser(userId);
  if (authError) {
    throw new Error(`Cloud rows deleted, but failed to delete auth user: ${authError.message}`);
  }

  return {
    deleted: true,
    cloud_tables_cleared: true,
    storage_objects_deleted: storageDeleted,
    auth_user_deleted: true,
    phone_note:
      'Your cloud Pedal Crew and 30/15 account data (including export files and event logs) is permanently deleted. Any workouts saved locally on your phone in the 30/15 Coach app remain on that device until you choose "Erase this phone" in the phone app settings.',
  };
}

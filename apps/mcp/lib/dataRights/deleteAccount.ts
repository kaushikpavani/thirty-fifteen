import type { SupabaseClient } from '@supabase/supabase-js';

export interface DeleteAccountResult {
  deleted: boolean;
  cloud_tables_cleared: boolean;
  auth_user_deleted: boolean;
  phone_note: string;
}

/**
 * Executes step 2 of delete_my_data using the service-role Supabase client:
 * 1. Calls delete_user_cloud_data(p_uid) RPC (deletes all Pedal Crew + 30/15 cloud rows)
 * 2. Deletes the auth.users record via Supabase Auth Admin API
 * Always reminds the rider that phone-local 30/15 history stays on their device unless erased there.
 */
export async function executeAccountDeletion(
  serviceClient: SupabaseClient,
  userId: string
): Promise<DeleteAccountResult> {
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
    auth_user_deleted: true,
    phone_note:
      'Your cloud Pedal Crew and 30/15 account data is permanently deleted. Any workouts saved locally on your phone in the 30/15 Coach app remain on that device until you choose "Erase this phone" in the phone app settings.',
  };
}

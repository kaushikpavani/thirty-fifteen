import type { SupabaseClient } from '@supabase/supabase-js';

export async function getIdempotentResult<T>(
  supabase: SupabaseClient,
  userId: string,
  toolName: string,
  clientId?: string
): Promise<T | null> {
  if (!clientId) return null;
  const { data } = await supabase
    .from('mcp_write_idempotency')
    .select('response_json')
    .eq('user_id', userId)
    .eq('tool_name', toolName)
    .eq('client_id', clientId)
    .maybeSingle();
  return (data?.response_json as T | undefined) ?? null;
}

export async function saveIdempotentResult(
  supabase: SupabaseClient,
  userId: string,
  toolName: string,
  clientId: string | undefined,
  responseJson: unknown
): Promise<void> {
  if (!clientId) return;
  await supabase.from('mcp_write_idempotency').upsert(
    {
      user_id: userId,
      tool_name: toolName,
      client_id: clientId,
      response_json: responseJson,
    },
    { onConflict: 'user_id,tool_name,client_id' }
  );
}

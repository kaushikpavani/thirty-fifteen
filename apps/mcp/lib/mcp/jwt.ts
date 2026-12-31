import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { supabaseAnonKey, supabaseServiceRoleKey, supabaseUrl } from './config';

export function decodeJwtPayload(token: string): Record<string, unknown> | null {
  const parts = token.split('.');
  if (parts.length < 2 || !parts[1]) return null;
  try {
    const padded = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = Buffer.from(padded, 'base64').toString('utf8');
    const payload = JSON.parse(json) as unknown;
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
    return payload as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function bearerTokenFromHeader(header: string | null): string | null {
  const match = header?.match(/^Bearer\s+(\S{20,8192})$/i);
  return match?.[1] ?? null;
}

export function audienceAllowed(aud: unknown, resourceUrl: string): boolean {
  const values =
    typeof aud === 'string' && aud.trim()
      ? [aud]
      : Array.isArray(aud)
        ? aud.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        : [];
  if (!values.length) return false;
  return values.includes('authenticated') || values.includes(resourceUrl);
}

/** Creates an RLS-scoped Supabase client acting strictly as the authenticated rider. */
export function createUserSupabaseClient(accessToken: string): SupabaseClient {
  return createClient(supabaseUrl(), supabaseAnonKey(), {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Creates a service-role Supabase client for cron, inbound webhooks, and account deletion. */
export function createServiceSupabaseClient(): SupabaseClient {
  const key = supabaseServiceRoleKey();
  if (!key) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY is not configured');
  }
  return createClient(supabaseUrl(), key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export interface VerifiedMcpUser {
  userId: string;
  email: string | null;
  accessToken: string;
  clientId: string;
}

export async function verifyMcpBearerToken(
  token: string,
  resourceUrl: string
): Promise<VerifiedMcpUser | null> {
  const payload = decodeJwtPayload(token);
  if (!payload || !audienceAllowed(payload.aud, resourceUrl)) {
    return null;
  }

  const client = createUserSupabaseClient(token);
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user?.id) {
    return null;
  }

  return {
    userId: data.user.id,
    email: data.user.email ?? null,
    accessToken: token,
    clientId: typeof payload.client_id === 'string' ? payload.client_id : 'mcp-client',
  };
}

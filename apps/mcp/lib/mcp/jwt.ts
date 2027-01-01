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
  displayName: string | null;
  accessToken: string;
  clientId: string;
}

/**
 * Extracts a friendly first name from Supabase auth user metadata (Google/Apple)
 * or falls back to the email local part when no name metadata is present.
 */
export function extractFirstNameFromAuthUser(user: {
  user_metadata?: Record<string, unknown> | null;
  email?: string | null;
}): string | null {
  const meta = user.user_metadata && typeof user.user_metadata === 'object' ? user.user_metadata : null;
  if (meta) {
    const directFirst = [meta.given_name, meta.first_name].find(
      (v): v is string => typeof v === 'string' && v.trim().length > 0
    );
    if (directFirst) return directFirst.trim().split(/\s+/)[0]!;

    // Apple Sign In can occasionally pass a nested name object
    if (meta.name && typeof meta.name === 'object' && 'firstName' in meta.name) {
      const fn = (meta.name as { firstName?: unknown }).firstName;
      if (typeof fn === 'string' && fn.trim().length > 0) return fn.trim().split(/\s+/)[0]!;
    }

    const full = [meta.full_name, meta.name, meta.display_name, meta.preferred_username].find(
      (v): v is string => typeof v === 'string' && v.trim().length > 0
    );
    if (full) {
      const firstToken = full.trim().split(/\s+/)[0];
      if (firstToken) return firstToken;
    }
  }

  if (typeof user.email === 'string' && user.email.includes('@')) {
    const local = user.email.split('@')[0]?.trim();
    if (local) return local;
  }

  return null;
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
    displayName: extractFirstNameFromAuthUser({
      user_metadata: data.user.user_metadata as Record<string, unknown> | null | undefined,
      email: data.user.email ?? null,
    }),
    accessToken: token,
    clientId: typeof payload.client_id === 'string' ? payload.client_id : 'mcp-client',
  };
}

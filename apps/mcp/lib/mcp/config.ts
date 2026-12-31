import { BRAND } from '@pedalcrew/coach-core';

export const MCP_RESOURCE_METADATA_PATH = '/.well-known/oauth-protected-resource';

export function appBaseUrl(requestUrl?: string): string {
  const envUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (envUrl) return envUrl.replace(/\/+$/, '');
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
  if (requestUrl) {
    try {
      return new URL(requestUrl).origin;
    } catch {
      // fall through
    }
  }
  return BRAND.webUrl;
}

export function supabaseUrl(): string {
  return process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || 'https://fcunibywhitwynpfxvuu.supabase.co';
}

export function supabaseAnonKey(): string {
  return process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() || '';
}

export function supabaseServiceRoleKey(): string {
  return process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || '';
}

export function protectedResourceMetadata(requestUrl?: string) {
  const base = appBaseUrl(requestUrl);
  const authServer = `${supabaseUrl()}/auth/v1`;
  return {
    resource: `${base}/api/mcp`,
    authorization_servers: [authServer],
    bearer_methods_supported: ['header'],
    scopes_supported: ['openid', 'profile', 'email'],
    resource_name: BRAND.name,
    resource_documentation: base,
  };
}

import { supabaseAnonKey, supabaseUrl } from '../mcp/config';

export type SocialProvider = 'google' | 'apple';

export interface SocialProviderAvailability {
  google: boolean;
  apple: boolean;
}

const PROVIDER_HOSTS: Record<SocialProvider, string> = {
  google: 'accounts.google.com',
  apple: 'appleid.apple.com',
};

/**
 * A provider is usable for browser sign-in only when Supabase answers its
 * /authorize call with a redirect to the provider. A provider can be switched
 * on in the dashboard yet still fail here (Apple returns
 * "Unsupported provider: missing OAuth secret" until its Services ID and
 * client secret are saved), so the flag alone is not enough.
 */
export function isProviderRedirect(provider: SocialProvider, status: number, location: string | null): boolean {
  if (status < 300 || status >= 400 || !location) return false;
  try {
    return new URL(location).host === PROVIDER_HOSTS[provider];
  } catch {
    return false;
  }
}

async function probe(provider: SocialProvider): Promise<boolean> {
  const key = supabaseAnonKey();
  if (!key) return false;
  const url = new URL(`${supabaseUrl()}/auth/v1/authorize`);
  url.searchParams.set('provider', provider);
  url.searchParams.set('redirect_to', 'https://heypedalcrew.com/oauth/consent');
  try {
    const res = await fetch(url, {
      headers: { apikey: key },
      redirect: 'manual',
      signal: AbortSignal.timeout(5000),
      next: { revalidate: 300 },
    });
    return isProviderRedirect(provider, res.status, res.headers.get('location'));
  } catch {
    return false;
  }
}

export async function socialProviderAvailability(): Promise<SocialProviderAvailability> {
  const [google, apple] = await Promise.all([probe('google'), probe('apple')]);
  return { google, apple };
}

/** Where the provider sends the rider back: this consent request, so the flow resumes. */
export function consentReturnUrl(origin: string, authorizationId: string): string {
  return `${origin.replace(/\/+$/, '')}/oauth/consent?authorization_id=${encodeURIComponent(authorizationId)}`;
}

/** Reads an OAuth error the provider or Supabase put in the query or hash after a failed sign-in. */
export function readOAuthReturnError(search: string, hash: string): string | null {
  for (const raw of [search, hash.replace(/^#/, '')]) {
    const params = new URLSearchParams(raw.replace(/^\?/, ''));
    const code = params.get('error_code') ?? params.get('error');
    if (!code) continue;
    const description = params.get('error_description');
    if (code === 'access_denied') return 'Sign-in was cancelled.';
    return description ? `Sign-in did not finish: ${description}` : 'Sign-in did not finish. Please try again.';
  }
  return null;
}

import { describe, expect, it } from 'vitest';
import { consentReturnUrl, isProviderRedirect, readOAuthReturnError } from '../lib/oauth/providers';

describe('chat-app sign-in helpers', () => {
  it('treats a redirect to the provider as available', () => {
    expect(isProviderRedirect('google', 302, 'https://accounts.google.com/o/oauth2/v2/auth?client_id=x')).toBe(true);
    expect(isProviderRedirect('apple', 302, 'https://appleid.apple.com/auth/authorize?client_id=x')).toBe(true);
  });

  it('treats a provider error or a redirect elsewhere as unavailable', () => {
    expect(isProviderRedirect('apple', 400, null)).toBe(false);
    expect(isProviderRedirect('apple', 302, null)).toBe(false);
    expect(isProviderRedirect('google', 302, 'https://heypedalcrew.com/oauth/consent')).toBe(false);
    expect(isProviderRedirect('google', 302, 'not a url')).toBe(false);
    expect(isProviderRedirect('apple', 302, 'https://accounts.google.com/')).toBe(false);
  });

  it('returns to the same consent request after Google or Apple sign-in', () => {
    expect(consentReturnUrl('https://heypedalcrew.com', 'abc 123')).toBe(
      'https://heypedalcrew.com/oauth/consent?authorization_id=abc%20123',
    );
    expect(consentReturnUrl('https://heypedalcrew.com/', 'xyz')).toBe(
      'https://heypedalcrew.com/oauth/consent?authorization_id=xyz',
    );
  });

  it('reads sign-in errors from the query or the hash', () => {
    expect(readOAuthReturnError('?authorization_id=a', '')).toBeNull();
    expect(readOAuthReturnError('', '#error=access_denied&error_code=access_denied')).toBe('Sign-in was cancelled.');
    expect(readOAuthReturnError('?error=server_error&error_description=Oops', '')).toBe('Sign-in did not finish: Oops');
  });
});

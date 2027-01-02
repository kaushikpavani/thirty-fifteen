import { afterEach, describe, expect, it } from 'vitest';
import {
  requireSecret,
  signViewTelemetryToken,
  verifyViewTelemetryToken,
} from '../lib/security/secrets';
import { POST as postTelemetry } from '../app/api/mcp/view-telemetry/route';

describe('Security hardening (secrets + view-telemetry)', () => {
  const origNodeEnv = process.env.NODE_ENV;

  afterEach(() => {
    (process.env as Record<string, string | undefined>).NODE_ENV = origNodeEnv;
    delete process.env.__TEST_SECRET_A;
  });

  it('requireSecret throws in production when env vars are missing, but uses fallback in dev/test', () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = 'test';
    expect(
      requireSecret({ name: 'test secret', envVars: ['__TEST_SECRET_A'], devFallback: 'dev-ok' })
    ).toBe('dev-ok');

    (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
    expect(() =>
      requireSecret({ name: 'test secret', envVars: ['__TEST_SECRET_A'], devFallback: 'dev-ok' })
    ).toThrow(/Missing required production secret/);

    process.env.__TEST_SECRET_A = 'real-prod-secret';
    expect(
      requireSecret({ name: 'test secret', envVars: ['__TEST_SECRET_A'], devFallback: 'dev-ok' })
    ).toBe('real-prod-secret');
  });

  it('view telemetry token signs and verifies per view slug', () => {
    const tok = signViewTelemetryToken('today-brief');
    expect(verifyViewTelemetryToken('today-brief', tok)).toBe(true);
    expect(verifyViewTelemetryToken('week-plan', tok)).toBe(false);
    expect(verifyViewTelemetryToken('today-brief', 'tampered.token')).toBe(false);
  });

  it('POST /api/mcp/view-telemetry rejects invalid event, slug, missing/bad token, disallowed origin, and oversized body', async () => {
    const validTok = signViewTelemetryToken('today-brief');

    const badOrigin = await postTelemetry(
      new Request('https://heypedalcrew.com/api/mcp/view-telemetry', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: 'https://evil.example.com' },
        body: JSON.stringify({ event: 'ui_initialized', view_slug: 'today-brief', telemetry_token: validTok }),
      })
    );
    expect(badOrigin.status).toBe(403);

    const tooBig = await postTelemetry(
      new Request('https://heypedalcrew.com/api/mcp/view-telemetry', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ event: 'ui_initialized', view_slug: 'today-brief', pad: 'x'.repeat(5000) }),
      })
    );
    expect(tooBig.status).toBe(413);

    const badEvent = await postTelemetry(
      new Request('https://heypedalcrew.com/api/mcp/view-telemetry', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ event: 'arbitrary_event', view_slug: 'today-brief', telemetry_token: validTok }),
      })
    );
    expect(badEvent.status).toBe(400);

    const badSlug = await postTelemetry(
      new Request('https://heypedalcrew.com/api/mcp/view-telemetry', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ event: 'ui_initialized', view_slug: 'nope-slug', telemetry_token: validTok }),
      })
    );
    expect(badSlug.status).toBe(400);

    const missingTok = await postTelemetry(
      new Request('https://heypedalcrew.com/api/mcp/view-telemetry', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ event: 'ui_initialized', view_slug: 'today-brief' }),
      })
    );
    expect(missingTok.status).toBe(401);

    const ok = await postTelemetry(
      new Request('https://heypedalcrew.com/api/mcp/view-telemetry', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'https://claude.ai' },
        body: new URLSearchParams({
          event: 'ui_initialized',
          view_slug: 'today-brief',
          telemetry_token: validTok,
        }).toString(),
      })
    );
    expect(ok.status).toBe(200);
    expect(ok.headers.get('access-control-allow-origin')).toBe('https://claude.ai');
  });
});

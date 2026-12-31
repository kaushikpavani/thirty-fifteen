/**
 * Vercel AI Gateway configuration for Pedal Crew email reply parsing.
 * Mirrors BioAge's free-tier-eligible default (google/gemini-2.5-flash-lite),
 * with BioAge's moonshotai/kimi-k3.2-flash available as paid fallback via AI_REPLY_MODEL.
 */

export const DEFAULT_REPLY_MODEL = 'google/gemini-2.5-flash-lite';
export const PAID_FALLBACK_REPLY_MODEL = 'moonshotai/kimi-k3.2-flash';
export const DEFAULT_GATEWAY_BASE_URL = 'https://ai-gateway.vercel.sh/v1';
export const DEFAULT_GATEWAY_TIMEOUT_MS = 20_000;
export const DEFAULT_MAX_429_RETRIES = 2;

export function resolveReplyModel(): string {
  return process.env.AI_REPLY_MODEL?.trim() || DEFAULT_REPLY_MODEL;
}

export function isGatewayDisabled(): boolean {
  const raw = (process.env.AI_GATEWAY_DISABLED ?? '').trim().toLowerCase();
  return raw === '1' || raw === 'true';
}

export function resolveGatewayApiKey(): string | null {
  return process.env.AI_GATEWAY_API_KEY?.trim() || process.env.VERCEL_OIDC_TOKEN?.trim() || null;
}

export function isGatewayConfigured(): boolean {
  return !isGatewayDisabled() && resolveGatewayApiKey() !== null;
}

import {
  DEFAULT_GATEWAY_BASE_URL,
  DEFAULT_GATEWAY_TIMEOUT_MS,
  DEFAULT_MAX_429_RETRIES,
  isGatewayConfigured,
  resolveGatewayApiKey,
  resolveReplyModel,
} from './config';
import { EmailReplyParseSchema, type EmailReplyParse } from './replySchema';

export interface ParseReplyInput {
  replyText: string;
  todayIso: string;
  unitSystem: 'imperial' | 'metric';
  /** Optional custom fetch for deterministic testing */
  fetchFn?: typeof fetch;
  /** Optional custom sleep for testing 429 backoff without waiting */
  sleepFn?: (ms: number) => Promise<void>;
}

export interface ParseReplyOutcome {
  ok: boolean;
  parsed?: EmailReplyParse;
  model: string;
  usedFallbackParser: boolean;
  rateLimited?: boolean;
  latencyMs: number;
  errorCode?: string;
}

const FORBIDDEN_PATTERNS: Array<{ re: RegExp; action: 'delete_my_data' | 'export_my_data' | 'connect_source' | 'change_email' }> = [
  { re: /\b(delete|erase|wipe)\b.*\b(account|data|everything)\b/i, action: 'delete_my_data' },
  { re: /\b(export|download)\b.*\b(my data|all data|zip)\b/i, action: 'export_my_data' },
  { re: /\b(connect|link|authorize)\b.*\b(intervals|garmin|strava|whoop|oura|withings)\b/i, action: 'connect_source' },
  { re: /\b(change|update)\b.*\b(my email|email address|login)\b/i, action: 'change_email' },
];

/**
 * Deterministic rule-based parser used as zero-cost fallback when AI Gateway isn't configured yet,
 * and as a fast pre-check for strictly forbidden email actions.
 */
export function heuristicParseEmailReply(replyText: string, todayIso: string, unitSystem: 'imperial' | 'metric'): EmailReplyParse {
  const text = replyText.trim();

  for (const fp of FORBIDDEN_PATTERNS) {
    if (fp.re.test(text)) {
      return {
        intent: 'forbidden',
        activities: [],
        measurements: [],
        forbidden_action: fp.action,
        summary: `Refused forbidden email action: ${fp.action}`,
      };
    }
  }

  // Pause intent
  const pauseMatch = text.match(/\bpause\b.*?(\d+)\s*(day|week)/i);
  if (pauseMatch) {
    const n = Number(pauseMatch[1]);
    const days = pauseMatch[2].toLowerCase().startsWith('week') ? n * 7 : n;
    return {
      intent: 'pause',
      activities: [],
      measurements: [],
      pause_days: Math.min(90, Math.max(1, days)),
      summary: `Pause emails for ${days} days.`,
    };
  }

  // Adjust plan intent
  if (/\b(move|shift|swap|reschedule)\b.*\b(ride|workout|session|long ride|saturday|sunday|tuesday|thursday)\b/i.test(text)) {
    const reason = /rain|storm|snow|wind|weather/i.test(text)
      ? 'weather'
      : /travel|flight|trip/i.test(text)
        ? 'travel'
        : /sick|ill|cold|fever/i.test(text)
          ? 'illness'
          : /tired|sore|fatigue|exhausted/i.test(text)
            ? 'fatigue'
            : 'schedule';
    return {
      intent: 'adjust_plan',
      activities: [],
      measurements: [],
      adjust_plan: { reason, changes: text.slice(0, 280) },
      summary: `Plan adjustment requested (${reason}).`,
    };
  }

  // Status query intent
  if (/\?$/.test(text) && /\b(average|how many|trend|ftp|power|hours|miles|mileage|progress|weight)\b/i.test(text)) {
    return {
      intent: 'status_query',
      activities: [],
      measurements: [],
      status_question: text.slice(0, 280),
      summary: 'Read-only status question.',
    };
  }

  // Extract ride & measurement items
  const activities: EmailReplyParse['activities'] = [];
  const measurements: EmailReplyParse['measurements'] = [];

  const distMatch = text.match(/(\d+(?:\.\d+)?)\s*(miles?|mi\b|km\b|kilometers?)/i);
  const hmMatch = text.match(/(\d+)\s*h(?:ours?|rs?)?\s*(?:(\d+)\s*m(?:in(?:utes?)?)?)?/i);
  const minOnlyMatch = !hmMatch ? text.match(/(\d+)\s*(?:min(?:utes?)?|m\b)/i) : null;
  const powerMatch = text.match(/(\d{2,3})\s*(?:w\b|watts?)/i);
  const hrMatch = text.match(/(\d{2,3})\s*bpm/i);
  const rpeMatch = text.match(/rpe\s*(\d{1,2})/i);

  let durationMin: number | undefined;
  if (hmMatch) {
    durationMin = Number(hmMatch[1]) * 60 + (hmMatch[2] ? Number(hmMatch[2]) : 0);
  } else if (minOnlyMatch) {
    durationMin = Number(minOnlyMatch[1]);
  }

  if (distMatch || durationMin) {
    const distance = distMatch ? Number(distMatch[1]) : undefined;
    const distanceUnit = distMatch
      ? distMatch[2].toLowerCase().startsWith('k')
        ? 'km'
        : 'mi'
      : unitSystem === 'metric'
        ? 'km'
        : 'mi';
    activities.push({
      title: 'Logged via email',
      local_date: todayIso,
      duration_min: durationMin ?? (distance ? Math.round(distance * (distanceUnit === 'mi' ? 4 : 2.5)) : 45),
      distance,
      distance_unit: distanceUnit,
      avg_power_w: powerMatch ? Number(powerMatch[1]) : undefined,
      avg_hr_bpm: hrMatch ? Number(hrMatch[1]) : undefined,
      rpe: rpeMatch ? Math.min(10, Math.max(1, Number(rpeMatch[1]))) : /felt strong/i.test(text) ? 7 : undefined,
      notes: text.slice(0, 280),
    });
  }

  const weightMatch = text.match(/(\d{2,3}(?:\.\d+)?)\s*(lbs?|pounds?|kg\b|kilograms?)/i);
  if (weightMatch) {
    const val = Number(weightMatch[1]);
    const isKg = weightMatch[2].toLowerCase().startsWith('k');
    measurements.push({
      type_code: 'weight_kg',
      value: val,
      unit: isKg ? 'kg' : 'lb',
      local_date: todayIso,
    });
  }

  const sleepMatch = text.match(/slept\s*(\d+(?:\.\d+)?)\s*h/i);
  if (sleepMatch) {
    measurements.push({
      type_code: 'sleep_hours',
      value: Number(sleepMatch[1]),
      unit: 'h',
      local_date: todayIso,
    });
  }

  if (activities.length > 0 || measurements.length > 0) {
    return {
      intent: 'log',
      activities,
      measurements,
      summary: `Logged ${activities.length} ride(s) and ${measurements.length} measurement(s).`,
    };
  }

  return {
    intent: 'unclear',
    activities: [],
    measurements: [],
    clarifying_question: 'Did you want me to log a ride, record a weight/sleep check-in, or adjust this week’s plan?',
    summary: 'Unclear reply; asking one short clarifying question.',
  };
}

const SYSTEM_PROMPT = `You are Pedal Crew's cycling coach email reply parser.
Extract structured JSON matching the schema from the rider's short email reply.
Rules:
- Never invent power/watts if the rider didn't mention them.
- Strictly classify account deletion, full data export, connecting external accounts, or changing account email as intent "forbidden" with the matching forbidden_action.
- If the reply is ambiguous, return intent "unclear" with one short clarifying_question.
- Return ONLY valid JSON.`;

/**
 * Parses an inbound email reply via Vercel AI Gateway (with 429 exponential backoff: 1s -> 3s).
 * Falls back cleanly to deterministic heuristic parsing if AI Gateway isn't configured yet.
 */
export async function parseEmailReply(input: ParseReplyInput): Promise<ParseReplyOutcome> {
  const start = Date.now();
  const model = resolveReplyModel();

  // Always enforce forbidden-action guard deterministically first
  const preCheck = heuristicParseEmailReply(input.replyText, input.todayIso, input.unitSystem);
  if (preCheck.intent === 'forbidden') {
    return {
      ok: true,
      parsed: preCheck,
      model: 'deterministic-guard',
      usedFallbackParser: true,
      latencyMs: Date.now() - start,
    };
  }

  if (!isGatewayConfigured()) {
    return {
      ok: true,
      parsed: preCheck,
      model: 'heuristic-fallback',
      usedFallbackParser: true,
      latencyMs: Date.now() - start,
    };
  }

  const apiKey = resolveGatewayApiKey()!;
  const fetchFn = input.fetchFn ?? fetch;
  const sleepFn = input.sleepFn ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  const backoffMs = [1000, 3000];

  for (let attempt = 0; attempt <= DEFAULT_MAX_429_RETRIES; attempt++) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), DEFAULT_GATEWAY_TIMEOUT_MS);
      const resp = await fetchFn(`${DEFAULT_GATEWAY_BASE_URL}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          temperature: 0,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: SYSTEM_PROMPT },
            {
              role: 'user',
              content: `Today is ${input.todayIso}. Rider prefers ${input.unitSystem} units. Reply:
${input.replyText.slice(0, 1500)}`,
            },
          ],
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (resp.status === 429) {
        if (attempt < DEFAULT_MAX_429_RETRIES) {
          await sleepFn(backoffMs[attempt] ?? 3000);
          continue;
        }
        return {
          ok: false,
          model,
          usedFallbackParser: false,
          rateLimited: true,
          latencyMs: Date.now() - start,
          errorCode: 'HTTP_429',
        };
      }

      if (!resp.ok) {
        return {
          ok: false,
          model,
          usedFallbackParser: false,
          latencyMs: Date.now() - start,
          errorCode: `HTTP_${resp.status}`,
        };
      }

      const data = (await resp.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const rawContent = data.choices?.[0]?.message?.content;
      if (!rawContent) {
        return {
          ok: false,
          model,
          usedFallbackParser: false,
          latencyMs: Date.now() - start,
          errorCode: 'EMPTY_RESPONSE',
        };
      }

      const json = JSON.parse(rawContent) as unknown;
      const parsed = EmailReplyParseSchema.parse(json);
      return {
        ok: true,
        parsed,
        model,
        usedFallbackParser: false,
        latencyMs: Date.now() - start,
      };
    } catch (err) {
      return {
        ok: false,
        model,
        usedFallbackParser: false,
        latencyMs: Date.now() - start,
        errorCode: err instanceof Error ? err.name : 'PARSE_ERROR',
      };
    }
  }

  return {
    ok: false,
    model,
    usedFallbackParser: false,
    rateLimited: true,
    latencyMs: Date.now() - start,
    errorCode: 'HTTP_429',
  };
}

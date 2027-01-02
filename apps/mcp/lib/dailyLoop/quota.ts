/**
 * Resend free-tier quota guard (3,000/month, 100/day UTC — BOTH outbound and inbound count).
 * Strict 3-tier priority order:
 *   Priority 1 (reply_confirmation, security_notice): allowed up to 100/day (20/day reserved headroom)
 *   Priority 2 (event_brief, weekly_insight): allowed up to 80/day
 *   Priority 3 (morning_fallback): allowed up to 70/day
 */

export const RESEND_FREE_DAILY_CAP = 100;
export const RESEND_FREE_MONTHLY_CAP = 3000;

export type EmailPriority = 1 | 2 | 3;

export type EmailKind =
  | 'reply_confirmation'
  | 'security_notice'
  | 'event_brief'
  | 'post_ride_note'
  | 'weekly_insight'
  | 'morning_fallback'
  | 'inbound_reply';

export function priorityForKind(kind: EmailKind): EmailPriority {
  switch (kind) {
    case 'reply_confirmation':
    case 'security_notice':
    case 'inbound_reply':
      return 1;
    case 'event_brief':
    case 'post_ride_note':
    case 'weekly_insight':
      return 2;
    case 'morning_fallback':
      return 3;
  }
}

export interface QuotaCheckInput {
  dailyUsed: number;
  monthlyUsed: number;
  kind: EmailKind;
}

export interface QuotaDecision {
  allowed: boolean;
  priority: EmailPriority;
  dailyLimitForPriority: number;
  reason?: string;
}

export function evaluateResendQuota(input: QuotaCheckInput): QuotaDecision {
  const priority = priorityForKind(input.kind);
  const dailyLimitForPriority = priority === 1 ? RESEND_FREE_DAILY_CAP : priority === 2 ? 80 : 70;

  if (input.monthlyUsed >= RESEND_FREE_MONTHLY_CAP) {
    return {
      allowed: false,
      priority,
      dailyLimitForPriority,
      reason: `Monthly Resend free-tier cap reached (${input.monthlyUsed}/${RESEND_FREE_MONTHLY_CAP}).`,
    };
  }
  if (input.dailyUsed >= dailyLimitForPriority) {
    return {
      allowed: false,
      priority,
      dailyLimitForPriority,
      reason: `UTC daily quota threshold reached for priority ${priority} (${input.dailyUsed}/${dailyLimitForPriority}).`,
    };
  }
  return { allowed: true, priority, dailyLimitForPriority };
}

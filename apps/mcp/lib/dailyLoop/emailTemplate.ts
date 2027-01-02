import { BRAND } from '@pedalcrew/coach-core';

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface EmailShellInput {
  kicker: string;
  title: string;
  subtitle?: string;
  bodyHtml: string;
  footerHtml?: string;
}

/** Shared responsive Pedal Crew HTML email shell. */
export function renderEmailShell(input: EmailShellInput): string {
  const footer =
    input.footerHtml ??
    'Reply directly to this email with questions or to adjust your plan, or tell your chat coach &ldquo;pause emails&rdquo; anytime.';
  return `<!doctype html>
<html>
<body style="margin:0;padding:0;background:#0f172a;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#e2e8f0;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0f172a;padding:24px 12px;">
    <tr><td align="center">
      <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#111827;border:1px solid #1e293b;border-radius:16px;overflow:hidden;">
        <tr><td style="padding:20px 24px 14px;border-bottom:1px solid #1e293b;">
          <div style="font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#34d399;">${escapeHtml(BRAND.name)} &middot; ${escapeHtml(input.kicker)}</div>
          <h1 style="margin:6px 0 0;font-size:21px;line-height:1.25;color:#f8fafc;">${escapeHtml(input.title)}</h1>
          ${input.subtitle ? `<div style="margin-top:4px;font-size:13px;color:#94a3b8;">${escapeHtml(input.subtitle)}</div>` : ''}
        </td></tr>
        <tr><td style="padding:18px 24px;">${input.bodyHtml}</td></tr>
        <tr><td style="padding:14px 24px 20px;border-top:1px solid #1e293b;font-size:12px;color:#64748b;line-height:1.5;">${footer}</td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

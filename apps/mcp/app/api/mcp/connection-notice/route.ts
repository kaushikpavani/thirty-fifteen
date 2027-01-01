import { NextResponse } from 'next/server';
import { BRAND } from '@pedalcrew/coach-core';
import { appBaseUrl } from '@/lib/mcp/config';
import { createServiceSupabaseClient, verifyMcpBearerToken } from '@/lib/mcp/jwt';
import { sendGuardedEmail } from '@/lib/dailyLoop/resend';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const authHeader = request.headers.get('authorization');
  const token = authHeader?.replace(/^Bearer\s+/i, '').trim() ?? '';
  const user = await verifyMcpBearerToken(token, `${appBaseUrl(request.url)}/api/mcp`);
  if (!user || !user.email) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  const body = (await request.json().catch(() => ({}))) as { clientName?: string };
  const clientName = body.clientName?.trim() || 'a chat assistant';
  const supabase = createServiceSupabaseClient();

  const res = await sendGuardedEmail({
    supabase,
    userId: user.userId,
    to: user.email,
    subject: `[${BRAND.name}] New chat connection authorized (${clientName})`,
    text: `A new chat client (${clientName}) was just connected to your ${BRAND.name} account. If this wasn't you, remove ${BRAND.name} from the connectors (or plugins) page in that chat app's settings right away. That cuts off its access immediately.`,
    kind: 'security_notice',
    idempotencyKey: `conn-notice/${user.userId}/${clientName}/${new Date().toISOString().slice(0, 13)}`,
  });

  await supabase.from('audit_events').insert({
    user_id: user.userId,
    event_type: 'oauth_authorized',
    source: 'oauth',
    actor: 'rider',
    client_name: clientName,
    detail: { security_notice_sent: res.sent },
  });

  return NextResponse.json({ ok: true, sent: res.sent });
}

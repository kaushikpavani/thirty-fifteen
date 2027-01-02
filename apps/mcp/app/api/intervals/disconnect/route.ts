import { NextRequest, NextResponse } from 'next/server';
import { createServiceSupabaseClient } from '@/lib/mcp/jwt';
import { revokeIntervalsConnection } from '@/lib/ingest/intervalsOAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const auth = request.headers.get('authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!token) {
    return NextResponse.json({ error: 'Missing Authorization Bearer token.' }, { status: 401 });
  }

  const serviceClient = createServiceSupabaseClient();
  const { data, error } = await serviceClient.auth.getUser(token);
  if (error || !data?.user?.id) {
    return NextResponse.json({ error: 'Invalid or expired session.' }, { status: 401 });
  }

  const res = await revokeIntervalsConnection(serviceClient, data.user.id);
  return NextResponse.json({ ok: true, disconnected: true, revoked_remote: res.revokedRemote });
}

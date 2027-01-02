import { NextRequest, NextResponse } from 'next/server';
import { createServiceSupabaseClient } from '@/lib/mcp/jwt';
import { createSupabaseStore } from '@/lib/mcp/store';
import { runLogActivity } from '@/lib/mcp/tools';
import { verifyActivityUploadToken } from '@/lib/ingest/uploadToken';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

export async function POST(request: NextRequest) {
  const token = request.nextUrl.searchParams.get('token')?.trim() ?? '';
  const verified = verifyActivityUploadToken(token);
  if (!verified) {
    return NextResponse.json({ error: 'Invalid or expired upload token. Call get_sync_status for a fresh URL.' }, { status: 401 });
  }

  let rawBytes: Uint8Array;
  const contentType = request.headers.get('content-type') || '';
  if (contentType.includes('multipart/form-data')) {
    const form = await request.formData();
    const file = form.get('file');
    if (!(file instanceof Blob)) {
      return NextResponse.json({ error: 'Missing "file" field in multipart/form-data.' }, { status: 400 });
    }
    rawBytes = new Uint8Array(await file.arrayBuffer());
  } else {
    const buf = await request.arrayBuffer();
    rawBytes = new Uint8Array(buf);
  }

  if (rawBytes.length === 0) {
    return NextResponse.json({ error: 'Empty request body. POST raw or gzipped .fit, .gpx, or .tcx bytes.' }, { status: 400 });
  }

  const title = request.nextUrl.searchParams.get('title') || undefined;
  const source = request.nextUrl.searchParams.get('source') || 'strava';
  const sourceRecordId = request.nextUrl.searchParams.get('source_record_id') || undefined;
  const formatParam = request.nextUrl.searchParams.get('format');
  const fileFormat = formatParam === 'fit' || formatParam === 'gpx' || formatParam === 'tcx' ? formatParam : undefined;

  try {
    const serviceClient = createServiceSupabaseClient();
    const store = createSupabaseStore(serviceClient, verified.userId, null, () => serviceClient, null);
    const out = await runLogActivity(store, {
      title,
      source,
      source_record_id: sourceRecordId,
      actor: 'host_assistant',
      file_base64: Buffer.from(rawBytes).toString('base64'),
      file_format: fileFormat,
    });

    const sc = out.structuredContent as Record<string, unknown>;
    return NextResponse.json({
      ok: true,
      imported_count: sc.imported_count ?? 0,
      updated_count: sc.updated_count ?? 0,
      skipped_duplicates: sc.skipped_duplicates ?? 0,
      streams_saved: Boolean(sc.streams_saved),
      activity: sc.activity ?? null,
      post_ride_note: sc.post_ride_note ?? null,
      summary: out.text,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to parse activity file.';
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

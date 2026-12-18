import { processImage } from '../../../../lib/image-processor';
import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { authClient } from '../../../../lib/auth';
import { parseAppOrigin } from '../../../../lib/app-origin';
import { readStorageServerConfig } from '../../../../lib/runtime-config';
import { detectRasterImage } from '../../../../lib/media-security';
import { MAX_MEMBER_IMAGE_BYTES, isAllowedMemberImage } from '../../../../lib/community-security';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const expectedOrigin = parseAppOrigin(process.env.APP_ORIGIN)?.origin;
  const requestOrigin = request.headers.get('origin');
  let originMatches = false;
  try { originMatches = Boolean(expectedOrigin && requestOrigin && new URL(requestOrigin).origin === expectedOrigin); } catch { originMatches = false; }
  if (!originMatches) return NextResponse.json({ error: 'origin_not_allowed' }, { status: 403 });

  const storageConfig = readStorageServerConfig(process.env, process.env.NODE_ENV === 'production');
  if (!storageConfig) return NextResponse.json({ error: 'storage_not_configured' }, { status: 503 });

  try {
    const userClient = await authClient(true);
    const { data: { user }, error } = await userClient.auth.getUser();
    if (error || !user?.email_confirmed_at) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
    const session = await userClient.rpc('dx_session_active');
    if (session.error || session.data !== true) return NextResponse.json({ error: 'inactive_session' }, { status: 401 });

    const contentLength = request.headers.get('content-length');
    if (!contentLength || !/^\d+$/.test(contentLength)) return NextResponse.json({ error: 'content_length_required' }, { status: 411 });
    const declaredLength = Number(contentLength);
    if (!Number.isSafeInteger(declaredLength) || declaredLength < 1 || declaredLength > MAX_MEMBER_IMAGE_BYTES + 128 * 1024) {
      return NextResponse.json({ error: 'request_too_large' }, { status: 413 });
    }
    if (!/^multipart\/form-data\s*;/i.test(request.headers.get('content-type') ?? '')) {
      return NextResponse.json({error: 'invalid_form'}, {status: 400});
    }
    const form = await request.formData().catch(() => null);
    if (!form || form.getAll('file').length !== 1) return NextResponse.json({error: 'invalid_form'}, {status: 400});
    const file = form.get('file');
    if (!(file instanceof File) || !isAllowedMemberImage(file.type, file.size)) {
      return NextResponse.json({ error: 'invalid_file_size' }, { status: 413 });
    }
    const input = new Uint8Array(await file.arrayBuffer());
    const detected = detectRasterImage(input);
    if (input.byteLength !== file.size || !detected || detected.contentType !== file.type) {
      return NextResponse.json({ error: 'image_signature_mismatch' }, { status: 415 });
    }
    const bytes = await processImage(input, detected.contentType, MAX_MEMBER_IMAGE_BYTES);
    if (!bytes) return NextResponse.json({ error: 'invalid_image' }, { status: 415 });
    const quota = await userClient.rpc('dx_reserve_member_media_upload');
    if (quota.error?.code === '54000') return NextResponse.json({ error: 'upload_rate_limited' }, { status: 429 });
    if (quota.error || quota.data !== true) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
    const objectPath = `${user.id}/${crypto.randomUUID()}.${detected.extension}`;
    const service = createClient(storageConfig.url, storageConfig.serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
    const { error: uploadError } = await service.storage.from('dx-member-media').upload(objectPath, bytes, {
      contentType: detected.contentType, cacheControl: '86400', upsert: false,
    });
    if (uploadError) return NextResponse.json({ error: 'upload_failed' }, { status: 502 });
    const { data } = service.storage.from('dx-member-media').getPublicUrl(objectPath);
    return NextResponse.json({ path: objectPath, publicUrl: data.publicUrl }, { status: 201, headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: 'unexpected_upload_error' }, { status: 500 });
  }
}

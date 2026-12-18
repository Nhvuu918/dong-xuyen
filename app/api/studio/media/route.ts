import { processImage } from '../../../../lib/image-processor';
import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { authClient } from '../../../../lib/auth';
import { parseAppOrigin } from '../../../../lib/app-origin';
import { readStorageServerConfig } from '../../../../lib/runtime-config';
import { detectRasterImage, isMediaKind, MAX_MEDIA_BYTES, sanitizeOriginalName } from '../../../../lib/media-security';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function POST(request: NextRequest) {
  const configuredOrigin = parseAppOrigin(process.env.APP_ORIGIN)?.origin;
  const requestOrigin = request.headers.get('origin');
  let originMatches = false;
  try { originMatches = Boolean(configuredOrigin && requestOrigin && new URL(requestOrigin).origin === configuredOrigin); } catch { originMatches = false; }
  if (!originMatches) return NextResponse.json({ error: 'origin_not_allowed' }, { status: 403 });

  const storageConfig = readStorageServerConfig(process.env, process.env.NODE_ENV === 'production');
  if (!storageConfig) return NextResponse.json({ error: 'media_storage_not_configured' }, { status: 503 });

  try {
    const userClient = await authClient(true);
    const { data: { user }, error: userError } = await userClient.auth.getUser();
    if (userError || !user?.email_confirmed_at) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
    const session = await userClient.rpc('dx_session_active');
    if (session.error || session.data !== true) return NextResponse.json({error:'inactive_session'}, {status:401});
    const { data: isAdmin, error: adminError } = await userClient.rpc('dx_is_admin');
    if (adminError || isAdmin !== true) return NextResponse.json({ error: 'forbidden' }, { status: 403 });

    const rawLength = request.headers.get('content-length');
    if (!rawLength || !/^\d+$/.test(rawLength)) return NextResponse.json({ error: 'content_length_required' }, { status: 411 });
    const declaredLength = Number(rawLength);
    if (!Number.isSafeInteger(declaredLength) || declaredLength < 1 || declaredLength > MAX_MEDIA_BYTES + 128 * 1024) return NextResponse.json({ error: 'request_too_large' }, { status: 413 });
    if (!/^multipart\/form-data\s*;/i.test(request.headers.get('content-type') ?? '')) {
      return NextResponse.json({error: 'invalid_form'}, {status: 400});
    }
    const form = await request.formData().catch(() => null);
    if (!form || form.getAll('file').length !== 1) return NextResponse.json({error: 'invalid_form'}, {status: 400});
    const file = form.get('file');
    const alt = form.get('altText');
    const kind = form.get('kind');
    if (!(file instanceof File) || typeof alt !== 'string' || !isMediaKind(kind)) {
      return NextResponse.json({ error: 'invalid_form' }, { status: 400 });
    }
    if (file.size < 1 || file.size > MAX_MEDIA_BYTES || [...alt].length > 160) {
      return NextResponse.json({ error: 'file_or_alt_text_limit' }, { status: 413 });
    }
    const input = new Uint8Array(await file.arrayBuffer());
    const detected = detectRasterImage(input);
    if (input.byteLength !== file.size || !detected || detected.contentType !== file.type) {
      return NextResponse.json({ error: 'image_signature_mismatch' }, { status: 415 });
    }

    const bytes = await processImage(input, detected.contentType, MAX_MEDIA_BYTES);
    if (!bytes) return NextResponse.json({ error: 'invalid_image' }, { status: 415 });
    const safeOriginalName = sanitizeOriginalName(file.name, `image.${detected.extension}`);
    const objectPath = `${user.id}/${crypto.randomUUID()}.${detected.extension}`;
    const service = createClient(storageConfig.url, storageConfig.serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
    const { error: uploadError } = await service.storage.from('dx-site-media').upload(objectPath, bytes, {
      contentType: file.type,
      cacheControl: '31536000',
      upsert: false,
    });
    if (uploadError) return NextResponse.json({ error: 'upload_failed' }, { status: 502 });

    const { data: assetId, error: registerError } = await userClient.rpc('dx_register_media_asset', {
      p_object_path: objectPath,
      p_original_name: safeOriginalName,
      p_content_type: file.type,
      p_byte_size: bytes.byteLength,
      p_alt_text: alt.trim(),
      p_kind: kind,
    });
    if (registerError || !assetId) {
      await service.storage.from('dx-site-media').remove([objectPath]);
      return NextResponse.json({ error: 'asset_registration_failed' }, { status: 400 });
    }

    const { data: publicData } = service.storage.from('dx-site-media').getPublicUrl(objectPath);
    return NextResponse.json({
      asset: {
        id: assetId,
        object_path: objectPath,
        original_name: safeOriginalName,
        content_type: file.type,
        byte_size: bytes.byteLength,
        alt_text: alt.trim(),
        kind,
        public_url: publicData.publicUrl,
      },
    }, { status: 201, headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: 'unexpected_upload_error' }, { status: 500 });
  }
}

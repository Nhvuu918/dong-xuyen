import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { parseAppOrigin } from '../../../lib/app-origin';
import { readStorageServerConfig } from '../../../lib/runtime-config';
import { RELEASE_VERSION, RELEASE_MIGRATION_LEVEL } from '../../../lib/release';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
  const config = readStorageServerConfig(process.env, process.env.NODE_ENV === 'production');
  const appOrigin = parseAppOrigin(process.env.APP_ORIGIN);
  if (!config || !appOrigin) {
    return NextResponse.json(
      { status: 'not_ready', checks: { supabase: Boolean(config), storage_credentials: Boolean(config), app_origin: Boolean(appOrigin), database_schema: false, release_contract: false } },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  try {
    const client = createClient(config.url, config.anonKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    const { data, error } = await client.rpc('dx_platform_release_status');
    const releaseContractMatches = !error && data?.version === RELEASE_VERSION && data?.migration_level === RELEASE_MIGRATION_LEVEL;
    const schemaReady = !error && data?.ready === true && releaseContractMatches;
    const checks = {
      supabase: true,
      storage_credentials: true,
      app_origin: true,
      database_schema: !error && data?.ready === true,
      release_contract: releaseContractMatches,
    };
    return NextResponse.json(
      { status: schemaReady ? 'ready' : 'not_ready', version: data?.version ?? null, expected_version: RELEASE_VERSION,
        build: process.env.DX_RELEASE_BUILD || null, migration_level: data?.migration_level ?? null, checks },
      { status: schemaReady ? 200 : 503, headers: { 'Cache-Control': 'no-store' } },
    );
  } catch {
    return NextResponse.json(
      { status: 'not_ready', checks: { supabase: true, storage_credentials: true, app_origin: true, database_schema: false, release_contract: false } },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
